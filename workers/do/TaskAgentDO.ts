import { DurableObject } from "cloudflare:workers";
import type { Env } from "../types";

// Minimal scaffold so the Workers test pool can instantiate the DO class.
// Real state + RPC methods are built test-first in Phase B/C/D/E.
export class TaskAgentDO extends DurableObject<Env> {}
