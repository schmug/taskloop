import type { TaskAgentDO } from "./do/TaskAgentDO";

export interface Env {
  TASK_AGENT: DurableObjectNamespace<TaskAgentDO>;
  DB: D1Database;
  AI: Ai;
  ACCESS_TEAM_DOMAIN: string;
  ACCESS_AUD: string;
  ALLOW_LOCAL_DEV_AUTH?: string;
  ASSETS: Fetcher; // provided by the assets binding
}
