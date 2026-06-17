import { DurableObject } from "cloudflare:workers";
import type { Env } from "../types";
import { DDL_STATEMENTS } from "./ddl";
import type { DayConfigRow, TaskRow } from "./schema";
import { DAY } from "../../shared/constants";
import { IntakeSchema, type Intake } from "../../shared/schemas";
import { newId } from "../../shared/ids";
import { nowSec } from "../../shared/time";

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

  async createTask(input: Intake): Promise<TaskRow> {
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
}
