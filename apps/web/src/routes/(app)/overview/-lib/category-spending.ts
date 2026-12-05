import type { AnalyticsContext, MonthBreakdown } from "#/lib/breakdown.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

import { spendingByDay, type SpendingDay } from "./spending.ts";

// A category's line on the spending chart (DESIGN.md, Overview): the running total of one
// top-level category's expenses, this month through today and the month before. A category holds
// the transactions the breakdown grouped under it, refunds netted as everywhere, so its line ends
// at the figure Breakdown shows for it.

export interface CategorySpending {
  readonly current: SpendingDay[];
  readonly previous: SpendingDay[];
}

/**
 * The running totals of the category `key` in `month` (through `today`) and in `before`, expense
 * breakdowns by category of a month and of the month before it. `transactions` holds both months.
 */
export function categorySpending(
  transactions: readonly Transaction[],
  month: MonthBreakdown,
  before: MonthBreakdown,
  key: string,
  ctx: AnalyticsContext,
  today: string,
): CategorySpending {
  const ids = new Set(
    [month, before].flatMap((b) => b.groups.find((g) => g.key === key)?.transactionIds ?? []),
  );
  const picked = transactions.filter((t) => ids.has(t.id));
  return {
    current: spendingByDay(picked, month.month, ctx, today),
    previous: spendingByDay(picked, before.month, ctx),
  };
}
