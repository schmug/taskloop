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
import { place, type Placeable } from "../scheduler/place";
import type { BlockRow } from "./schema";

export interface DayView {
  config: DayConfigRow;
  blocks: BlockRow[];
  backlog: SubtaskRow[];
}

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

  async schedule(day: string): Promise<{ placed: number; backlog: number }> {
    const cfg = await this.getDayConfig();
    const occupied = (
      this.sql.exec("SELECT slot_index FROM blocks WHERE day=?", day).toArray() as {
        slot_index: number;
      }[]
    ).map((r) => r.slot_index);

    const rows = this.sql
      .exec(
        `SELECT s.id AS subtaskId, s.estimated_blocks AS blocks, s.title AS title,
                t.due_date AS dueDate, s.created_at AS createdAt
         FROM subtasks s JOIN tasks t ON t.id = s.task_id
         WHERE t.status = 'planned'
           AND s.id NOT IN (SELECT subtask_id FROM blocks WHERE subtask_id IS NOT NULL)`,
      )
      .toArray() as unknown as Array<Placeable & { title: string }>;

    const { placements, backlog } = place(rows, occupied, cfg.slots);
    for (const p of placements) {
      const title = rows.find((r) => r.subtaskId === p.subtaskId)!.title;
      for (const slot of p.slotIndices) {
        this.sql.exec(
          `INSERT INTO blocks (id,subtask_id,day,slot_index,kind,origin,title,created_at) VALUES (?,?,?,?,?,?,?,?)`,
          newId(),
          p.subtaskId,
          day,
          slot,
          "focus",
          "agent",
          title,
          nowSec(),
        );
      }
    }
    // A task is 'scheduled' once none of its subtasks remain unblocked.
    this.sql.exec(
      `UPDATE tasks SET status='scheduled'
       WHERE status='planned'
         AND id NOT IN (
           SELECT s.task_id FROM subtasks s
           WHERE s.id NOT IN (SELECT subtask_id FROM blocks WHERE subtask_id IS NOT NULL)
         )`,
    );
    return { placed: placements.length, backlog: backlog.length };
  }

  private slotTaken(day: string, slot: number, exceptId?: string): boolean {
    const rows = this.sql
      .exec("SELECT id FROM blocks WHERE day=? AND slot_index=?", day, slot)
      .toArray() as { id: string }[];
    return rows.some((r) => r.id !== exceptId);
  }

  async addHumanBlock(input: { day: string; slot_index: number; title: string }): Promise<BlockRow> {
    if (this.slotTaken(input.day, input.slot_index)) throw new Error("slot occupied");
    const row: BlockRow = {
      id: newId(),
      subtask_id: null,
      day: input.day,
      slot_index: input.slot_index,
      kind: "focus",
      origin: "human",
      title: input.title,
      created_at: nowSec(),
    };
    this.sql.exec(
      `INSERT INTO blocks (id,subtask_id,day,slot_index,kind,origin,title,created_at) VALUES (?,?,?,?,?,?,?,?)`,
      row.id,
      row.subtask_id,
      row.day,
      row.slot_index,
      row.kind,
      row.origin,
      row.title,
      row.created_at,
    );
    return row;
  }

  async moveBlock(input: { id: string; day: string; slot_index: number }): Promise<BlockRow> {
    if (this.slotTaken(input.day, input.slot_index, input.id)) throw new Error("slot occupied");
    this.sql.exec(
      "UPDATE blocks SET day=?, slot_index=?, origin='human' WHERE id=?",
      input.day,
      input.slot_index,
      input.id,
    );
    const row = this.sql.exec("SELECT * FROM blocks WHERE id=?", input.id).one();
    if (!row) throw new Error("block not found");
    return row as unknown as BlockRow;
  }

  async deleteBlock(id: string): Promise<{ deleted: boolean }> {
    this.sql.exec("DELETE FROM blocks WHERE id=?", id);
    return { deleted: true };
  }

  async getDay(day: string): Promise<DayView> {
    const config = await this.getDayConfig();
    const blocks = this.sql
      .exec("SELECT * FROM blocks WHERE day=? ORDER BY slot_index", day)
      .toArray() as unknown as BlockRow[];
    const backlog = this.sql
      .exec(
        `SELECT s.* FROM subtasks s JOIN tasks t ON t.id = s.task_id
         WHERE t.status = 'planned'
           AND s.id NOT IN (SELECT subtask_id FROM blocks WHERE subtask_id IS NOT NULL)
         ORDER BY COALESCE(t.due_date, 9e18), s.created_at`,
      )
      .toArray() as unknown as SubtaskRow[];
    return { config, blocks, backlog };
  }
}
