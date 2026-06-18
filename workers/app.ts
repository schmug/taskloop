import { Hono } from "hono";
import type { Env } from "./types";
import { resolveEmail, AuthError } from "./auth";
import { resolveUser } from "./users";
import { tasksRoutes } from "./routes/tasks";
import { dayRoutes } from "./routes/day";
import { blockRoutes } from "./routes/blocks";

export { TaskAgentDO } from "./do/TaskAgentDO";

type Vars = { stub: DurableObjectStub<import("./do/TaskAgentDO").TaskAgentDO>; email: string };
const app = new Hono<{ Bindings: Env; Variables: Vars }>();

// Auth + per-person DO resolution for every /api route.
app.use("/api/*", async (c, next) => {
  let email: string;
  try {
    email = await resolveEmail(c.req.raw, c.env);
  } catch (e) {
    if (e instanceof AuthError)
      return c.json({ ok: false, error: { code: "unauthorized", message: "unauthorized" } }, 401);
    throw e;
  }
  const user = await resolveUser(c.env, email);
  const stub = c.env.TASK_AGENT.get(c.env.TASK_AGENT.idFromName(user.id));
  c.set("email", email);
  c.set("stub", stub);
  await next();
});

app.route("/api", tasksRoutes);
app.route("/api", dayRoutes);
app.route("/api", blockRoutes);

// SPA fallback: anything non-/api serves the built assets.
app.get("*", (c) => c.env.ASSETS.fetch(c.req.raw));

export default app;
