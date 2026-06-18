import { describe, it, expect } from "vitest";
import { slotTime, todayUTC } from "../../shared/time";

describe("slotTime", () => {
  it("computes focus windows on a 60-minute cadence (45 focus + 15 break)", () => {
    expect(slotTime("09:00", 0, 45, 15)).toEqual({ start: "09:00", end: "09:45" });
    expect(slotTime("09:00", 1, 45, 15)).toEqual({ start: "10:00", end: "10:45" });
    expect(slotTime("09:00", 7, 45, 15)).toEqual({ start: "16:00", end: "16:45" });
  });
});

describe("todayUTC", () => {
  it("returns a YYYY-MM-DD string", () => {
    expect(todayUTC()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
