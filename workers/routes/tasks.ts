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
  const stub = c.get("stub");
  const task = await stub.createTask(parsed.data);
  const plan = await stub.planTask(task.id);
  return c.json(ok({ task, plan }));
});

tasksRoutes.post("/tasks/:id/answers", async (c) => {
  const id = c.req.param("id");
  const body = await c.req.json<{ answers?: string[] }>().catch(() => ({ answers: [] }));
  const plan = await c.get("stub").planTask(id, body.answers ?? []);
  return c.json(ok({ taskId: id, plan }));
});

tasksRoutes.get("/tasks", async (c) => {
  const backlog = await c.get("stub").getBacklog();
  return c.json(ok(backlog));
});
