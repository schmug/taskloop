import { Hono } from "hono";
import type { Env } from "../types";
import { ok, err } from "../../shared/result";
import { IntakeSchema } from "../../shared/schemas";
import { todayUTC } from "../../shared/time";

type Vars = { stub: DurableObjectStub<import("../do/TaskAgentDO").TaskAgentDO> };
export const tasksRoutes = new Hono<{ Bindings: Env; Variables: Vars }>();

tasksRoutes.post("/tasks", async (c) => {
  const json = await c.req.json().catch(() => null);
  const parsed = IntakeSchema.safeParse(json);
  if (!parsed.success) return c.json(err("bad_input", parsed.error.message), 400);
  const date = c.req.query("date") ?? todayUTC();
  const stub = c.get("stub");
  const task = await stub.createTask(parsed.data);
  const plan = await stub.planTask(task.id);
  if (!plan.needs_clarification) await stub.schedule(date); // auto-block (Q4)
  return c.json(ok({ task, plan, day: await stub.getDay(date) }));
});

tasksRoutes.post("/tasks/:id/answers", async (c) => {
  const id = c.req.param("id");
  const date = c.req.query("date") ?? todayUTC();
  const body = await c.req.json<{ answers?: string[] }>().catch(() => ({ answers: [] }));
  const stub = c.get("stub");
  const plan = await stub.planTask(id, body.answers ?? []);
  if (!plan.needs_clarification) await stub.schedule(date);
  return c.json(ok({ taskId: id, plan, day: await stub.getDay(date) }));
});

tasksRoutes.get("/tasks", async (c) => {
  const backlog = await c.get("stub").getBacklog();
  return c.json(ok(backlog));
});
