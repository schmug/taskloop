import { Hono } from "hono";
import type { Env } from "../types";
import { ok, err } from "../../shared/result";
import { IntakeSchema } from "../../shared/schemas";

type Vars = { stub: DurableObjectStub<import("../do/TaskAgentDO").TaskAgentDO> };
export const tasksRoutes = new Hono<{ Bindings: Env; Variables: Vars }>();

tasksRoutes.post("/tasks", async (c) => {
  const json = await c.req.json().catch(() => null);
  const parsed = IntakeSchema.safeParse(json);
  if (!parsed.success) return c.json(err("bad_input", parsed.error.message), 400);
  const task = await c.get("stub").createTask(parsed.data);
  return c.json(ok(task));
});

tasksRoutes.get("/tasks", async (c) => {
  const backlog = await c.get("stub").getBacklog();
  return c.json(ok(backlog));
});
