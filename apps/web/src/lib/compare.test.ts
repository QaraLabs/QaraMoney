import { expect, it } from "vite-plus/test";

import { baseRanges } from "./compare.ts";
import { monthSchema } from "./month.ts";

const MAR = monthSchema.parse("2026-03");

it("compares a finished month with whole months", () => {
  expect(baseRanges(MAR, "previous", "2026-05-10")).toEqual([
    { from: "2026-02-01", to: "2026-03-01" },
  ]);
  expect(baseRanges(MAR, "year", "2026-05-10")).toEqual([{ from: "2025-03-01", to: "2025-04-01" }]);
  expect(baseRanges(MAR, "average", "2026-05-10").map((r) => r.from)).toEqual([
    "2025-12-01",
    "2026-01-01",
    "2026-02-01",
  ]);
  expect(baseRanges(MAR, "none", "2026-05-10")).toEqual([]);
});

it("cuts each base month to the same days while the month is running", () => {
  expect(baseRanges(MAR, "previous", "2026-03-10")).toEqual([
    { from: "2026-02-01", to: "2026-02-11" },
  ]);
  // past a shorter month's end, the whole of it
  expect(baseRanges(MAR, "previous", "2026-03-30")).toEqual([
    { from: "2026-02-01", to: "2026-03-01" },
  ]);
});
