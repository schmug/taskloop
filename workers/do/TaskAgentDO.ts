import { DurableObject } from "cloudflare:workers";
import type { Env } from "../types";
import { DDL_STATEMENTS } from "./ddl";
import type { DayConfigRow } from "./schema";
import { DAY } from "../../shared/constants";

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
}
