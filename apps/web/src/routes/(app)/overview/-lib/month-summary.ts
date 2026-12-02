import { flowsOf, oldestRateDate, type LedgerContext } from "#/lib/ledger.ts";
import { change, negate, ratio, sumMoney, type ConvertedTotal } from "#/lib/money.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

// The Overview's numbers for one month (DESIGN.md, Overview): what came in, what went out, what was
// moved to savings and what is left, each against the month before. Everything is in the main
// currency through explicit conversions.

export interface Stat {
  readonly total: ConvertedTotal;
  /** Relative change against the month before; null when that month had nothing. */
  readonly change: number | null;
}

/**
 * The month's net transfers between savings and the rest. A month that took more out of savings
 * than it put in reads as "Taken from savings" with a positive amount, never as a negative amount
 * "moved to savings" that is a share of income.
 */
export interface SavingsStat extends Stat {
  readonly direction: "moved" | "taken";
  /** The net amount, positive whichever way it went. `change` compares the signed net. */
  readonly total: ConvertedTotal;
  /** Share of income moved to savings; null when money was taken or there was no income. */
  readonly share: number | null;
}

export interface MonthSummary {
  readonly income: Stat;
  readonly expenses: Stat;
  readonly savings: SavingsStat;
  /** Income minus expenses minus the net moved to savings. */
  readonly leftOver: Stat;
  /** Share of income left over; null without income. */
  readonly leftShare: number | null;
}

export function monthSummary(
  month: readonly Transaction[],
  previous: readonly Transaction[],
  context: LedgerContext,
): MonthSummary {
  const now = flowsOf(month, context);
  const before = flowsOf(previous, context);
  const left = (flows: typeof now): ConvertedTotal => ({
    money: sumMoney(context.currency, [
      flows.income.money,
      negate(flows.expenses.money),
      negate(flows.movedToSavings.money),
    ]),
    rateDate: oldestRateDate(flows.income, flows.expenses, flows.movedToSavings),
  });
  const stat = (current: ConvertedTotal, earlier: ConvertedTotal): Stat => ({
    total: current,
    change: change(current.money, earlier.money),
  });
  const leftNow = left(now);
  const moved = now.movedToSavings;
  const taken = moved.money.units < 0;
  return {
    income: stat(now.income, before.income),
    expenses: stat(now.expenses, before.expenses),
    savings: {
      direction: taken ? "taken" : "moved",
      total: taken ? { ...moved, money: negate(moved.money) } : moved,
      change: change(moved.money, before.movedToSavings.money),
      share: taken ? null : ratio(moved.money, now.income.money),
    },
    leftOver: stat(leftNow, left(before)),
    leftShare: ratio(leftNow.money, now.income.money),
  };
}
