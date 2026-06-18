import { describe, it, expect } from "vitest";
import { place, type Placeable } from "../../workers/scheduler/place";

const item = (id: string, blocks: 1 | 2, dueDate: number | null, createdAt: number): Placeable =>
  ({ subtaskId: id, blocks, dueDate, createdAt });

describe("place", () => {
  it("places a single 1-block item at the first free slot", () => {
    const r = place([item("a", 1, null, 1)], [], 8);
    expect(r.placements).toEqual([{ subtaskId: "a", slotIndices: [0] }]);
    expect(r.backlog).toEqual([]);
  });

  it("places sequential 1-block items in adjacent slots", () => {
    const r = place([item("a", 1, null, 1), item("b", 1, null, 2)], [], 8);
    expect(r.placements).toEqual([
      { subtaskId: "a", slotIndices: [0] },
      { subtaskId: "b", slotIndices: [1] },
    ]);
  });

  it("places a 2-block item in consecutive slots", () => {
    const r = place([item("a", 2, null, 1)], [], 8);
    expect(r.placements).toEqual([{ subtaskId: "a", slotIndices: [0, 1] }]);
  });

  it("skips human-occupied slots", () => {
    const r = place([item("a", 1, null, 1)], [0], 8); // slot 0 taken by a human
    expect(r.placements).toEqual([{ subtaskId: "a", slotIndices: [1] }]);
  });

  it("never straddles an occupied slot for a 2-block item", () => {
    const r = place([item("a", 2, null, 1)], [1], 8); // 0 free, 1 taken
    expect(r.placements).toEqual([{ subtaskId: "a", slotIndices: [2, 3] }]);
  });

  it("orders by due date, then FIFO", () => {
    // b is due sooner though created later -> b first
    const r = place([item("a", 1, 2000, 1), item("b", 1, 1000, 2)], [], 8);
    expect(r.placements[0].subtaskId).toBe("b");
    expect(r.placements[1].subtaskId).toBe("a");
  });

  it("overflows to the backlog when the day is full", () => {
    const items = Array.from({ length: 9 }, (_, i) => item(`s${i}`, 1, null, i));
    const r = place(items, [], 8);
    expect(r.placements).toHaveLength(8);
    expect(r.backlog).toEqual(["s8"]);
  });
});
