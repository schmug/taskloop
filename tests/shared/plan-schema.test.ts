import { describe, it, expect } from "vitest";
import { PlanResultSchema } from "../../shared/schemas";

describe("PlanResultSchema", () => {
  it("accepts a clarification result", () => {
    const r = PlanResultSchema.parse({ needs_clarification: true, questions: ["Which client?"] });
    expect(r.needs_clarification).toBe(true);
  });
  it("accepts a valid plan with 1- and 2-block subtasks", () => {
    const r = PlanResultSchema.parse({
      needs_clarification: false,
      subtasks: [
        { title: "Outline", estimated_blocks: 1, tags: ["writing"], confidence: 0.8 },
        { title: "Draft", estimated_blocks: 2, tags: ["writing"], confidence: 0.6 },
      ],
      overall_confidence: 0.7,
      rationale: "Two-step writing task.",
    });
    expect(r.needs_clarification).toBe(false);
  });
  it("rejects a subtask estimated above 2 blocks", () => {
    expect(() =>
      PlanResultSchema.parse({
        needs_clarification: false,
        subtasks: [{ title: "Big", estimated_blocks: 3, tags: [], confidence: 0.5 }],
        overall_confidence: 0.5,
        rationale: "x",
      }),
    ).toThrow();
  });
});
