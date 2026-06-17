import { z } from "zod";

export const IntakeSchema = z.object({
  title: z.string().min(1).max(500),
  estimated_blocks: z.number().int().min(1).max(8).nullable().optional(),
  priority: z.enum(["low", "normal", "high"]).default("normal"),
  due_date: z.number().int().nullable().optional(),
  hard_constraint: z.string().max(500).nullable().optional(),
});
export type Intake = z.infer<typeof IntakeSchema>;
