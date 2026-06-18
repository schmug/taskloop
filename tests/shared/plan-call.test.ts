import { describe, it, expect, vi } from "vitest";
import { parseModelPlan, callModel } from "../../workers/agent/plan";

const goodPlan = JSON.stringify({
  needs_clarification: false,
  subtasks: [{ title: "Draft", estimated_blocks: 2, tags: ["writing"], confidence: 0.7 }],
  overall_confidence: 0.7,
  rationale: "single writing task",
});

describe("parseModelPlan", () => {
  it("parses a clean JSON object", () => {
    const r = parseModelPlan(goodPlan);
    expect(r.needs_clarification).toBe(false);
  });
  it("strips markdown fences and surrounding prose", () => {
    const r = parseModelPlan("Here you go:\n```json\n" + goodPlan + "\n```");
    expect(r.needs_clarification).toBe(false);
  });
  it("throws on a >2-block estimate", () => {
    const bad = JSON.stringify({ needs_clarification: false, subtasks: [{ title: "x", estimated_blocks: 5, tags: [], confidence: 0.5 }], overall_confidence: 0.5, rationale: "x" });
    expect(() => parseModelPlan(bad)).toThrow();
  });
});

describe("callModel", () => {
  it("returns a parsed plan on the first good response", async () => {
    const ai = { run: vi.fn().mockResolvedValue({ response: goodPlan }) };
    const r = await callModel(ai as any, [{ role: "user", content: "x" }]);
    expect(r.needs_clarification).toBe(false);
    expect(ai.run).toHaveBeenCalledTimes(1);
  });
  it("retries on a bad response then succeeds", async () => {
    const ai = { run: vi.fn()
      .mockResolvedValueOnce({ response: "not json" })
      .mockResolvedValueOnce({ response: goodPlan }) };
    const r = await callModel(ai as any, [{ role: "user", content: "x" }]);
    expect(r.needs_clarification).toBe(false);
    expect(ai.run).toHaveBeenCalledTimes(2);
  });
  it("throws after exhausting retries", async () => {
    const ai = { run: vi.fn().mockResolvedValue({ response: "never valid" }) };
    await expect(callModel(ai as any, [{ role: "user", content: "x" }])).rejects.toThrow();
    expect(ai.run).toHaveBeenCalledTimes(3);
  });
});
