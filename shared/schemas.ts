import { z } from "zod";

export const IntakeSchema = z.object({
  title: z.string().min(1).max(500),
  estimated_blocks: z.number().int().min(1).max(8).nullable().optional(),
  priority: z.enum(["low", "normal", "high"]).default("normal"),
  due_date: z.number().int().nullable().optional(),
  hard_constraint: z.string().max(500).nullable().optional(),
});
export type Intake = z.infer<typeof IntakeSchema>;
// Input shape (pre-defaults): callers may omit `priority`; the schema fills it.
export type IntakeInput = z.input<typeof IntakeSchema>;

export const PlanSubtaskSchema = z.object({
  title: z.string().min(1).max(300),
  estimated_blocks: z.union([z.literal(1), z.literal(2)]), // >2 must be decomposed, so never appears
  tags: z.array(z.string().min(1).max(40)).max(8),
  confidence: z.number().min(0).max(1),
});
export type PlanSubtask = z.infer<typeof PlanSubtaskSchema>;

export const PlanResultSchema = z.discriminatedUnion("needs_clarification", [
  z.object({
    needs_clarification: z.literal(true),
    questions: z.array(z.string().min(1)).min(1).max(5),
  }),
  z.object({
    needs_clarification: z.literal(false),
    subtasks: z.array(PlanSubtaskSchema).min(1).max(8),
    overall_confidence: z.number().min(0).max(1),
    rationale: z.string().min(1).max(400),
  }),
]);
export type PlanResult = z.infer<typeof PlanResultSchema>;
