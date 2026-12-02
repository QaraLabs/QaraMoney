import type { AnalyticsContext } from "#/lib/breakdown.ts";
import { flowOf } from "#/lib/ledger.ts";
import { sumMoney, type Money } from "#/lib/money.ts";
import { monthRange, type Month } from "#/lib/month.ts";
import { convertAt, eachDay, shiftDate } from "#/lib/rates.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

// The Overview's spending line (DESIGN.md, Overview): a month's expenses day by day, refunds netted
// against their category as everywhere else, with the running total the line draws. Transfers and
// savings moves are not spending.

export interface SpendingDay {
  /** Day of the month, from 1. */
  readonly day: number;
  readonly date: string;
  /** Spent on this day. */
  readonly spent: Money;
  /** Spent from the 1st through this day. */
  readonly total: Money;
}

/** Every day of `month` up to `through` (inclusive, when it falls inside the month), in `ctx.rates.base`. */
export function spendingByDay(
  transactions: readonly Transaction[],
  month: Month,
  ctx: AnalyticsContext,
  through?: string,
): SpendingDay[] {
  const { from, to } = monthRange(month);
  const last = through !== undefined && through < to ? through : shiftDate(to, -1);
  const base = ctx.rates.base;
  const byDate = new Map<string, Money[]>();
  for (const t of transactions) {
    if (t.date < from || t.date > last) continue;
    const flow = flowOf(t, ctx.accountsById, ctx.tagsById);
    if (flow === null || flow.side !== "expense") continue;
    byDate.set(t.date, [
      ...(byDate.get(t.date) ?? []),
      convertAt(flow.amount, t.date, ctx.rates).money,
    ]);
  }
  let running: Money = { units: 0, instrument: base };
  return eachDay(from, last).map((date, i) => {
    const spent = sumMoney(base, byDate.get(date) ?? []);
    running = sumMoney(base, [running, spent]);
    return { day: i + 1, date, spent, total: running };
  });
}
