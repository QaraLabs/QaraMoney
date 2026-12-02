import { describe, expect, it } from "vite-plus/test";

import { monthBreakdown, type AnalyticsContext } from "#/lib/breakdown.ts";
import { monthSchema } from "#/lib/month.ts";
import { buildRateTable } from "#/lib/rates.ts";
import { demoDiff, demoIds } from "#/shared/api/zenmoney/fixture.ts";

import { spendingByDay } from "./spending.ts";

const d = demoDiff(new Date(2026, 10, 18));
const transactions = d.transaction ?? [];
const ctx: AnalyticsContext = {
  accountsById: new Map((d.account ?? []).map((a) => [a.id, a])),
  tagsById: new Map((d.tag ?? []).map((t) => [t.id, t])),
  merchantsById: new Map((d.merchant ?? []).map((m) => [m.id, m])),
  rates: buildRateTable({
    base: demoIds.instrument.KZT,
    instruments: d.instrument ?? [],
    days: [],
    maxAgeDays: 0,
  }),
};
const OCT = monthSchema.parse("2026-10");

describe("spending by day", () => {
  it("runs through every day of a past month and ends at the month's expenses", () => {
    const days = spendingByDay(transactions, OCT, ctx);
    expect(days).toHaveLength(31);
    expect(days[0]?.date).toBe("2026-10-01");
    expect(days.at(-1)?.total).toEqual(
      monthBreakdown(transactions, OCT, "expense", "category", ctx).total,
    );
  });

  it("stops at the day given and never goes down without a refund", () => {
    const days = spendingByDay(transactions, OCT, ctx, "2026-10-10");
    expect(days).toHaveLength(10);
    for (let i = 1; i < days.length; i++)
      expect(days[i]?.total.units).toBe(
        (days[i - 1]?.total.units ?? 0) + (days[i]?.spent.units ?? 0),
      );
  });
});
