import { describe, expect, it } from "vite-plus/test";

import { monthBreakdown, type AnalyticsContext } from "#/lib/breakdown.ts";
import { monthSchema } from "#/lib/month.ts";
import { buildRateTable } from "#/lib/rates.ts";
import { demoDiff, demoIds } from "#/shared/api/zenmoney/fixture.ts";

import { paceOf } from "./pace.ts";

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

describe("spending pace", () => {
  for (const by of ["category", "payee"] as const) {
    const nov = monthBreakdown(transactions, NOV, "expense", by, ctx);
    const oct = monthBreakdown(transactions, OCT, "expense", by, ctx);

    it(`ends each month at the picked ${by}'s total`, () => {
      const line = nov.groups.find((g) => oct.groups.some((o) => o.key === g.key && g.key !== ""));
      if (!line) throw new Error("no line in both months");
      const pace = paceOf(transactions, nov, oct, line.key, ctx, "2026-11-30");
      expect(pace.current.at(-1)?.total).toEqual(line.total);
      expect(pace.previous.at(-1)?.total).toEqual(
        oct.groups.find((g) => g.key === line.key)?.total,
      );
    });
  }

  it("runs over all expenses when nothing is picked", () => {
    const nov = monthBreakdown(transactions, NOV, "expense", "category", ctx);
    const oct = monthBreakdown(transactions, OCT, "expense", "category", ctx);
    const pace = paceOf(transactions, nov, oct, undefined, ctx, "2026-11-30");
    expect(pace.current.at(-1)?.total).toEqual(nov.total);
    expect(pace.previous.at(-1)?.total).toEqual(oct.total);
  });
});
