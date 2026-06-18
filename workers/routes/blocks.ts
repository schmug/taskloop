import { Hono } from "hono";
import { z } from "zod";
import type { Env } from "../types";
import { ok, err } from "../../shared/result";

type Vars = { stub: DurableObjectStub<import("../do/TaskAgentDO").TaskAgentDO> };
export const blockRoutes = new Hono<{ Bindings: Env; Variables: Vars }>();

const CreateBlock = z.object({
  day: z.string(),
  slot_index: z.number().int().min(0),
  title: z.string().min(1),
});

blockRoutes.post("/blocks", async (c) => {
  const parsed = CreateBlock.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(err("bad_input", parsed.error.message), 400);
  try {
    return c.json(ok(await c.get("stub").addHumanBlock(parsed.data)));
  } catch (e) {
    return c.json(err("conflict", (e as Error).message), 409);
  }
});

const MoveBlock = z.object({ day: z.string(), slot_index: z.number().int().min(0) });

blockRoutes.patch("/blocks/:id", async (c) => {
  const parsed = MoveBlock.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json(err("bad_input", parsed.error.message), 400);
  try {
    return c.json(ok(await c.get("stub").moveBlock({ id: c.req.param("id"), ...parsed.data })));
  } catch (e) {
    return c.json(err("conflict", (e as Error).message), 409);
  }
});

blockRoutes.delete("/blocks/:id", async (c) => {
  return c.json(ok(await c.get("stub").deleteBlock(c.req.param("id"))));
});
