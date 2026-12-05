import type { AnalyticsContext, MonthBreakdown } from "#/lib/breakdown.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

import { spendingByDay, type SpendingDay } from "../../overview/-lib/spending.ts";

// Spending pace (DESIGN.md, Breakdown): the Overview's running total of expenses, narrowed to one
// line of the breakdown, against the month before. A line is a group's transactions as the
// breakdown grouped them, so the pace and the ranked list always agree on what the line holds.

/**
 * The running totals of `month` (through `today`) and of the month before, for the line `line`
 * groups by, or for all expenses without one. `month` and `before` are expense breakdowns of the
 * month and the month before, grouped the same way.
 */
export function paceOf(
  transactions: readonly Transaction[],
  month: MonthBreakdown,
  before: MonthBreakdown,
  line: string | undefined,
  ctx: AnalyticsContext,
  today: string,
): { current: SpendingDay[]; previous: SpendingDay[] } {
  const ids =
    line === undefined
      ? null
      : new Set(
          [month, before].flatMap(
            (b) => b.groups.find((g) => g.key === line)?.transactionIds ?? [],
          ),
        );
  const picked = ids ? transactions.filter((t) => ids.has(t.id)) : transactions;
  return {
    current: spendingByDay(picked, month.month, ctx, today),
    previous: spendingByDay(picked, before.month, ctx),
  };
}
