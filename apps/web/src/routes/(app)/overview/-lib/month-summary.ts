import { flowsOf, oldestRateDate, type LedgerContext } from "#/lib/ledger.ts";
import { change, negate, ratio, sumMoney, type ConvertedTotal } from "#/lib/money.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

// The Overview's numbers for one month (DESIGN.md, Overview): what came in, what went out, what was
// moved to savings and what is left, each against the month before. Everything is in the main currency through explicit conversions.

export interface Stat {
  readonly total: ConvertedTotal;
  /** Relative change against the month before; null when that month had nothing. */
  readonly change: number | null;
}

export interface MonthSummary {
  readonly income: Stat;
  readonly expenses: Stat;
  /** Net transfers into savings accounts. */
  readonly movedToSavings: Stat;
  /** Income minus expenses minus what was moved to savings. */
  readonly leftOver: Stat;
  /** Share of income moved to savings and left over; null without income. */
  readonly savedShare: number | null;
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
  return {
    income: stat(now.income, before.income),
    expenses: stat(now.expenses, before.expenses),
    movedToSavings: stat(now.movedToSavings, before.movedToSavings),
    leftOver: stat(leftNow, left(before)),
    savedShare: ratio(now.movedToSavings.money, now.income.money),
    leftShare: ratio(leftNow.money, now.income.money),
  };
}
