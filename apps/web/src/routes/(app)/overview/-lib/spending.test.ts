import { describe, expect, it } from "vite-plus/test";

import { monthBreakdown, type AnalyticsContext } from "#/lib/breakdown.ts";
import { monthSchema } from "#/lib/month.ts";
import { buildRateTable } from "#/lib/rates.ts";
import { demoDiff, demoIds } from "#/shared/api/zenmoney/fixture.ts";

import { plannedByDay, spendingByDay } from "./spending.ts";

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
const NOV = monthSchema.parse("2026-11");
const DEC = monthSchema.parse("2026-12");
const markers = d.reminderMarker ?? [];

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

describe("planned by day", () => {
  const spent = spendingByDay(transactions, NOV, ctx, "2026-11-18").at(-1)?.total;
  if (!spent) throw new Error("no spending");

  it("runs from today to the month's end on top of what was spent", () => {
    const days = plannedByDay(markers, NOV, ctx, "2026-11-18", spent);
    expect(days.map((p) => p.day)).toEqual([18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30]);
    for (const p of days) expect(p.total.units).toBe(spent.units);
  });

  it("adds a coming month's planned rent on its day, and not a processed one", () => {
    const zero = { units: 0, instrument: ctx.rates.base };
    const days = plannedByDay(markers, DEC, ctx, "2026-11-18", zero);
    expect(days).toHaveLength(31);
    const rent = days.filter((p) => p.expenses.units > 0);
    expect(rent.map((p) => p.date)).toEqual(["2026-12-16"]);
    expect(days.at(-1)?.total).toEqual(rent[0]?.expenses);
  });

  it("has nothing ahead in a month that has ended", () => {
    expect(plannedByDay(markers, OCT, ctx, "2026-11-18", spent)).toEqual([]);
  });
});
