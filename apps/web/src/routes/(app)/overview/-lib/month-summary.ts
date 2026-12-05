import type { AnalyticsContext } from "#/lib/breakdown.ts";
import { flowOf } from "#/lib/ledger.ts";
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
import { accountGroup, type AccountGroup } from "#/shared/api/zenmoney/accounts.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

// The Overview's numbers for one month (DESIGN.md, Overview): what came in, what went out, what
// savings gained and what is left, each against the month before.
//
// Income and expenses are `flowOf`'s, as in Breakdown and Trends: a refund lowers its category's
// expenses instead of counting as income, and each amount is converted at the rate of its own date.
// So the stats are the totals of the two donuts under them and of the month's bars in Trends.
//
// They add up: income − expenses = loans + added to savings + left over. A loan payment is not an
// expense (the debt shrinks by what was paid) but it is money gone, so it has a figure of its own
// rather than hiding in what is left.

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

/**
 * What the month's operations did to the loan accounts, read as savings are: `paid` is everything that
 * reached them (payments, from a card or from savings), `borrowed` everything that left (a loan paid
 * out, a purchase on the loan account). A transfer between two loan accounts is neither.
 */
export interface LoansStat extends Stat {
  /** `paid − borrowed`: negative in a month that borrowed more than it repaid. */
  readonly total: Money;
  readonly paid: Money;
  /** Positive. */
  readonly borrowed: Money;
  /** Expenses and loans together: what the month spent and repaid. */
  readonly withExpenses: Money;
}

export interface MonthSummary {
  readonly income: Stat;
  readonly expenses: Stat;
  readonly loans: LoansStat;
  readonly savings: SavingsStat;
  /** Income minus expenses, loans and what savings gained: what stayed on everyday accounts. */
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

interface Moves {
  /** What reached the group's accounts. */
  readonly into: Money;
  /** What left them. */
  readonly outOf: Money;
}

/**
 * The month's operations against one group of accounts: transfers in and out, and income or an
 * expense on one of its accounts itself (a deposit's interest, a purchase on a loan account). A
 * transfer inside the group is neither. Exchange-rate change is not an operation and is not here.
 */
function movesOf(
  transactions: readonly Transaction[],
  group: AccountGroup,
  ctx: AnalyticsContext,
): Moves {
  const into: Money[] = [];
  const outOf: Money[] = [];
  const inGroup = (id: string | null) => {
    const account = id === null ? undefined : ctx.accountsById.get(id);
    return account !== undefined && accountGroup(account) === group;
  };
  for (const t of transactions) {
    if (t.deleted) continue;
    const to = inGroup(t.incomeAccount);
    const from = inGroup(t.outcomeAccount);
    if (!to && !from) continue;
    const legs = transactionLegs(t);
    if (t.incomeAccount === t.outcomeAccount) {
      if (legs.income.units > 0) into.push(convertAt(legs.income, t.date, ctx.rates).money);
      if (legs.outcome.units > 0) outOf.push(convertAt(legs.outcome, t.date, ctx.rates).money);
    } else if (to && !from) {
      into.push(convertLeg(legs.income, legs.outcome, t.date, ctx.rates).money);
    } else if (from && !to) {
      outOf.push(convertLeg(legs.outcome, legs.income, t.date, ctx.rates).money);
    }
  }
  return { into: sumMoney(ctx.rates.base, into), outOf: sumMoney(ctx.rates.base, outOf) };
}

interface Totals {
  readonly income: Money;
  readonly expenses: Money;
  readonly savings: Moves;
  readonly saved: Money;
  readonly loans: Moves;
  readonly repaid: Money;
  readonly left: Money;
}

function totalsOf(transactions: readonly Transaction[], ctx: AnalyticsContext): Totals {
  const base = ctx.rates.base;
  const income: Money[] = [];
  const expenses: Money[] = [];
  for (const t of transactions) {
    if (t.deleted) continue;
    const flow = flowOf(t, ctx.accountsById, ctx.tagsById);
    if (flow !== null)
      (flow.side === "income" ? income : expenses).push(
        convertAt(flow.amount, t.date, ctx.rates).money,
      );
  }
  const savings = movesOf(transactions, "savings", ctx);
  const loans = movesOf(transactions, "loans", ctx);
  const saved = subtractMoney(savings.into, savings.outOf);
  const repaid = subtractMoney(loans.into, loans.outOf);
  const sums = { income: sumMoney(base, income), expenses: sumMoney(base, expenses) };
  return {
    ...sums,
    savings,
    saved,
    loans,
    repaid,
    left: sumMoney(base, [sums.income, negate(sums.expenses), negate(repaid), negate(saved)]),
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
    loans: {
      ...stat(now.repaid, before.repaid),
      paid: now.loans.into,
      borrowed: now.loans.outOf,
      withExpenses: sumMoney(ctx.rates.base, [now.expenses, now.repaid]),
    },
    savings: {
      ...stat(now.saved, before.saved),
      added: now.savings.into,
      taken: now.savings.outOf,
      share: shareOfIncome(now.saved, now.income),
    },
    leftOver: stat(now.left, before.left),
    leftShare: shareOfIncome(now.left, now.income),
  };
}
