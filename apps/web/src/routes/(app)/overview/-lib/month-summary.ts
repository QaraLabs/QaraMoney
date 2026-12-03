import type { AnalyticsContext } from "#/lib/breakdown.ts";
import { flowOf, isSavingsAccount } from "#/lib/ledger.ts";
import {
  change,
  negate,
  ratio,
  subtractMoney,
  sumMoney,
  transactionLegs,
  type Money,
} from "#/lib/money.ts";
import { convertAt, convertLeg } from "#/lib/rates.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

// The Overview's numbers for one month (DESIGN.md, Overview): what came in, what went out, what
// savings gained and what is left, each against the month before.
//
// Income and expenses are `flowOf`'s, as in Breakdown and Trends: a refund lowers its category's
// expenses instead of counting as income, and each amount is converted at the rate of its own date.
// So the stats are the totals of the two donuts under them and of the month's bars in Trends.
//
// The four add up: income − expenses = added to savings + left over.

export interface Stat {
  readonly total: Money;
  /** Relative change against the month before; null when that month had nothing. */
  readonly change: number | null;
}

/**
 * What the month's operations did to the savings accounts. `added` is everything that reached them:
 * transfers in, and income received on a savings account itself (a deposit's interest). `taken` is
 * everything that left: transfers out, and expenses paid from one. A transfer between two savings
 * accounts is neither. Exchange-rate change is not an operation and is not here; Savings shows it.
 */
export interface SavingsStat extends Stat {
  /** `added − taken`: negative in a month that took more out than it put in. */
  readonly total: Money;
  readonly added: Money;
  /** Positive. */
  readonly taken: Money;
  /** Share of income that went to savings; null when it is not a share (`shareOfIncome`). */
  readonly share: number | null;
}

export interface MonthSummary {
  readonly income: Stat;
  readonly expenses: Stat;
  readonly savings: SavingsStat;
  /** Income minus expenses minus what savings gained: what stayed outside savings. */
  readonly leftOver: Stat;
  /** Share of income left over; null when it is not a share (`shareOfIncome`). */
  readonly leftShare: number | null;
}

/**
 * A part of income as a share of it, or null when the figure would not be one: no income, an
 * overspent month (a negative share), or a part larger than the income (more than 100%). Early in
 * a month the income so far is often a small part of what moved, and "108% of income" or "−60% of
 * income" reads as noise; the stat then compares with the month before instead.
 */
function shareOfIncome(part: Money, income: Money): number | null {
  const share = ratio(part, income);
  return share === null || share < 0 || share > 1 ? null : share;
}

interface Totals {
  readonly income: Money;
  readonly expenses: Money;
  readonly added: Money;
  readonly taken: Money;
  readonly saved: Money;
  readonly left: Money;
}

function totalsOf(transactions: readonly Transaction[], ctx: AnalyticsContext): Totals {
  const base = ctx.rates.base;
  const income: Money[] = [];
  const expenses: Money[] = [];
  const added: Money[] = [];
  const taken: Money[] = [];
  for (const t of transactions) {
    if (t.deleted) continue;
    const flow = flowOf(t, ctx.accountsById, ctx.tagsById);
    if (flow !== null)
      (flow.side === "income" ? income : expenses).push(
        convertAt(flow.amount, t.date, ctx.rates).money,
      );

    const into = isSavingsAccount(ctx.accountsById.get(t.incomeAccount ?? ""));
    const outOf = isSavingsAccount(ctx.accountsById.get(t.outcomeAccount ?? ""));
    if (!into && !outOf) continue;
    const legs = transactionLegs(t);
    if (t.incomeAccount === t.outcomeAccount) {
      // income or an expense on the savings account itself
      if (legs.income.units > 0) added.push(convertAt(legs.income, t.date, ctx.rates).money);
      if (legs.outcome.units > 0) taken.push(convertAt(legs.outcome, t.date, ctx.rates).money);
    } else if (into && !outOf) {
      added.push(convertLeg(legs.income, legs.outcome, t.date, ctx.rates).money);
    } else if (outOf && !into) {
      taken.push(convertLeg(legs.outcome, legs.income, t.date, ctx.rates).money);
    }
  }
  const sums = {
    income: sumMoney(base, income),
    expenses: sumMoney(base, expenses),
    added: sumMoney(base, added),
    taken: sumMoney(base, taken),
  };
  const saved = subtractMoney(sums.added, sums.taken);
  return {
    ...sums,
    saved,
    left: sumMoney(base, [sums.income, negate(sums.expenses), negate(saved)]),
  };
}

export function monthSummary(
  month: readonly Transaction[],
  previous: readonly Transaction[],
  ctx: AnalyticsContext,
): MonthSummary {
  const now = totalsOf(month, ctx);
  const before = totalsOf(previous, ctx);
  const stat = (current: Money, earlier: Money): Stat => ({
    total: current,
    change: change(current, earlier),
  });
  return {
    income: stat(now.income, before.income),
    expenses: stat(now.expenses, before.expenses),
    savings: {
      ...stat(now.saved, before.saved),
      added: now.added,
      taken: now.taken,
      share: shareOfIncome(now.saved, now.income),
    },
    leftOver: stat(now.left, before.left),
    leftShare: shareOfIncome(now.left, now.income),
  };
}
