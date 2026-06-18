import { DurableObject } from "cloudflare:workers";
import type { Env } from "../types";
import { DDL_STATEMENTS } from "./ddl";
import type { DayConfigRow, TaskRow, SubtaskRow } from "./schema";
import { DAY } from "../../shared/constants";
import { IntakeSchema, type IntakeInput, type PlanResult } from "../../shared/schemas";
import { newId } from "../../shared/ids";
import { nowSec } from "../../shared/time";
import { buildMessages } from "../agent/prompt";
import { callModel } from "../agent/plan";

export class TaskAgentDO extends DurableObject<Env> {
  sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    ctx.blockConcurrencyWhile(async () => {
      for (const stmt of DDL_STATEMENTS) this.sql.exec(stmt);
      const row = this.sql.exec("SELECT COUNT(*) AS n FROM day_config").one() as { n: number };
      if (row.n === 0) {
        this.sql.exec(
          "INSERT INTO day_config (id, start_time, focus_min, break_min, slots) VALUES (1, ?, ?, ?, ?)",
          DAY.startTime,
          DAY.focusMin,
          DAY.breakMin,
          DAY.slots,
        );
      }
    });
  }

  async getDayConfig(): Promise<DayConfigRow> {
    return this.sql
      .exec("SELECT start_time, focus_min, break_min, slots FROM day_config WHERE id = 1")
      .one() as unknown as DayConfigRow;
  }

  async createTask(input: IntakeInput): Promise<TaskRow> {
    const parsed = IntakeSchema.parse(input);
    const row: TaskRow = {
      id: newId(),
      title: parsed.title,
      status: "captured",
      estimated_blocks: parsed.estimated_blocks ?? null,
      priority: parsed.priority,
      due_date: parsed.due_date ?? null,
      hard_constraint: parsed.hard_constraint ?? null,
      blocked_by: null,
      overall_confidence: null,
      rationale: null,
      created_at: nowSec(),
    };
    this.sql.exec(
      `INSERT INTO tasks (id,title,status,estimated_blocks,priority,due_date,hard_constraint,blocked_by,overall_confidence,rationale,created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      row.id,
      row.title,
      row.status,
      row.estimated_blocks,
      row.priority,
      row.due_date,
      row.hard_constraint,
      row.blocked_by,
      row.overall_confidence,
      row.rationale,
      row.created_at,
    );
    return row;
  }

  async getBacklog(): Promise<TaskRow[]> {
    return this.sql
      .exec(
        "SELECT * FROM tasks WHERE status IN ('captured','planned') ORDER BY COALESCE(due_date, 9e18), created_at",
      )
      .toArray() as unknown as TaskRow[];
  }

  async applyPlan(taskId: string, plan: PlanResult): Promise<SubtaskRow[]> {
    if (plan.needs_clarification) throw new Error("applyPlan called with a clarification result");
    const created: SubtaskRow[] = [];
    plan.subtasks.forEach((st, i) => {
      const row: SubtaskRow = {
        id: newId(),
        task_id: taskId,
        title: st.title,
        estimated_blocks: st.estimated_blocks,
        tags: JSON.stringify(st.tags),
        order_index: i,
        confidence: st.confidence,
        created_at: nowSec(),
      };
      this.sql.exec(
        `INSERT INTO subtasks (id,task_id,title,estimated_blocks,tags,order_index,confidence,created_at)
         VALUES (?,?,?,?,?,?,?,?)`,
        row.id,
        row.task_id,
        row.title,
        row.estimated_blocks,
        row.tags,
        row.order_index,
        row.confidence,
        row.created_at,
      );
      created.push(row);
    });
    this.sql.exec(
      "UPDATE tasks SET status='planned', overall_confidence=?, rationale=? WHERE id=?",
      plan.overall_confidence,
      plan.rationale,
      taskId,
    );
    return created;
  }

  async getSubtasks(taskId: string): Promise<SubtaskRow[]> {
    return this.sql
      .exec("SELECT * FROM subtasks WHERE task_id=? ORDER BY order_index", taskId)
      .toArray() as unknown as SubtaskRow[];
  }

  /** Run the model for a captured task. Returns the PlanResult; persists subtasks if it is a plan. */
  async planTask(taskId: string, answers: string[] = []): Promise<PlanResult> {
    const task = this.sql.exec("SELECT * FROM tasks WHERE id=?", taskId).one() as unknown as TaskRow;
    const intake = {
      title: task.title,
      priority: task.priority,
      due_date: task.due_date,
      hard_constraint: task.hard_constraint,
      estimated_blocks: task.estimated_blocks,
    };
    const result = await callModel(this.env.AI, buildMessages(intake as any, answers));
    if (!result.needs_clarification) {
      await this.applyPlan(taskId, result);
    }
    return result;
  }
}
