import { describe, expect, it } from "vite-plus/test";

import { comparison } from "./compare.ts";
import { monthSchema } from "./month.ts";

const month = (value: string) => monthSchema.parse(value);
const MAR = month("2026-03");
const finished = { today: "2026-05-10", startDay: 1, first: undefined };

describe("comparison", () => {
  it("compares a finished month with whole months", () => {
    expect(comparison(MAR, "previous", finished).ranges).toEqual([
      { from: "2026-02-01", to: "2026-03-01" },
    ]);
    expect(comparison(MAR, "year", finished).ranges).toEqual([
      { from: "2025-03-01", to: "2025-04-01" },
    ]);
    expect(comparison(MAR, "typical", finished).months).toEqual(["2025-12", "2026-01", "2026-02"]);
    expect(comparison(MAR, "previous", finished).days).toBeUndefined();
  });

  it("cuts each base month to the days gone by while the month runs", () => {
    const running = comparison(MAR, "typical", { ...finished, today: "2026-03-10" });
    expect(running.days).toBe(10);
    expect(running.ranges).toEqual([
      { from: "2025-12-01", to: "2025-12-11" },
      { from: "2026-01-01", to: "2026-01-11" },
      { from: "2026-02-01", to: "2026-02-11" },
    ]);
    // past a shorter month's end, the whole of it
    expect(comparison(MAR, "previous", { ...finished, today: "2026-03-30" }).ranges).toEqual([
      { from: "2026-02-01", to: "2026-03-01" },
    ]);
  });

  it("counts days from the user's month start", () => {
    // with the 25th, 2026-03 runs 25 Mar – 24 Apr; on 29 Mar five days have gone by
    const running = comparison(MAR, "previous", { ...finished, today: "2026-03-29", startDay: 25 });
    expect(running.days).toBe(5);
    expect(running.ranges).toEqual([{ from: "2026-02-25", to: "2026-03-02" }]);
  });

  it("leaves out months before the ledger's first", () => {
    const first = month("2026-01");
    expect(comparison(MAR, "typical", { ...finished, first }).months).toEqual([
      "2026-01",
      "2026-02",
    ]);
    expect(comparison(MAR, "year", { ...finished, first }).ranges).toEqual([]);
  });
});
