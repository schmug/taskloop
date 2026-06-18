import { Hono } from "hono";
import type { Env } from "../types";
import { ok } from "../../shared/result";
import { todayUTC } from "../../shared/time";

type Vars = { stub: DurableObjectStub<import("../do/TaskAgentDO").TaskAgentDO> };
export const dayRoutes = new Hono<{ Bindings: Env; Variables: Vars }>();

dayRoutes.get("/day", async (c) => {
  const date = c.req.query("date") ?? todayUTC();
  return c.json(ok(await c.get("stub").getDay(date)));
});

dayRoutes.post("/schedule/reflow", async (c) => {
  const date = c.req.query("date") ?? todayUTC();
  const res = await c.get("stub").schedule(date);
  return c.json(ok({ ...res, day: await c.get("stub").getDay(date) }));
});
