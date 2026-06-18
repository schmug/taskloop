import { describe, it, expect } from "vitest";
import { ok, err } from "../../shared/result";
import { newId } from "../../shared/ids";
import { nowSec } from "../../shared/time";
import { DAY } from "../../shared/constants";

describe("shared helpers", () => {
  it("ok/err build the ApiResult envelope", () => {
    expect(ok(42)).toEqual({ ok: true, data: 42 });
    expect(err("bad", "nope")).toEqual({ ok: false, error: { code: "bad", message: "nope" } });
  });
  it("newId returns sortable, unique uuidv7 strings", () => {
    const a = newId();
    const b = newId();
    expect(a).toMatch(/^[0-9a-f-]{36}$/);
    expect(a).not.toEqual(b);
    expect([b, a].sort()).toEqual([a, b]); // time-ordered
  });
  it("nowSec returns integer epoch seconds", () => {
    const t = nowSec();
    expect(Number.isInteger(t)).toBe(true);
    expect(t).toBeGreaterThan(1_700_000_000);
  });
  it("DAY defaults match the spec time model", () => {
    expect(DAY).toEqual({ slots: 8, focusMin: 45, breakMin: 15, startTime: "09:00" });
  });
});
