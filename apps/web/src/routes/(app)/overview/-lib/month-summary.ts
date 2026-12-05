import type { AnalyticsContext } from "#/lib/breakdown.ts";
import { flowOf } from "#/lib/ledger.ts";
import {
  change,
  negate,
  subtractMoney,
  sumMoney,
  transactionLegs,
  type Money,
} from "#/lib/money.ts";
import { convertAt, convertLeg } from "#/lib/rates.ts";
import { accountGroup, type AccountGroup } from "#/shared/api/zenmoney/accounts.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";
import { monthOf, monthRange, shiftMonth, type Month } from "#/lib/month.ts";
import { shiftDate } from "#/lib/rates.ts";

// The Overview's numbers for one month (DESIGN.md, Overview): what came in, what went out on
// expenses and on loans, and the month's result, with where that result sits.
//
// Income and expenses are `flowOf`'s, as in Breakdown and Trends: a refund lowers its category's
// expenses instead of counting as income, and each amount is converted at the rate of its own date.
// So the stats are the totals of the two donuts under them and of the month's bars in Trends.
//
// Both count on-balance accounts only (`flowOf`), so a deposit's interest is not income here.
//
// The result is income − expenses − loans: how much the money grew by the month's operations,
// cards and savings together. Moving money between a card and a deposit changes where the result
// sits, never the result: income parked on deposits the day it arrives and spent from them later is
// not money saved and then lost. A loan payment is not an expense (the debt shrinks by it) but the
// money is gone, so it has a figure of its own.

export interface Stat {
  readonly total: Money;
  /** Relative change against the month before; null when that month had nothing. */
  readonly change: number | null;
}

/**
 * What the month's operations did to the loan accounts: `paid` is everything that reached them
 * (payments, from a card or from savings), `borrowed` everything that left (a loan paid out, a
 * purchase on the loan account). A transfer between two loan accounts is neither.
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

/** Income − expenses − loans, split by where it sits. `inSavings + onAccounts = total`. */
export interface Result {
  readonly total: Money;
  /**
   * What the month's operations did to savings, net: transfers in and income on an on-balance
   * savings account, minus transfers out and expenses paid from one. An off-balance deposit's
   * interest is not in the result, so it is not here either. Exchange-rate change is
   * not an operation and is not here; Savings shows it.
   */
  readonly inSavings: Money;
  /** The rest: what the everyday accounts (and debts) gained or lost. */
  readonly onAccounts: Money;
}

export interface MonthSummary {
  readonly income: Stat;
  readonly expenses: Stat;
  readonly loans: LoansStat;
  readonly result: Result;
}

interface Moves {
  /** What reached the group's accounts. */
  readonly into: Money;
  /** What left them. */
  readonly outOf: Money;
}

/**
 * The month's operations against one group of accounts: transfers in and out, and income or an
 * expense on one of its accounts itself (interest, a purchase on a loan account) when that account
 * is in the balance, as `flowOf` counts it; otherwise the result would hold money income and
 * expenses leave out. A transfer inside the group is neither. Exchange-rate change is not an operation and is not here.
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
      if (ctx.accountsById.get(t.incomeAccount ?? "")?.inBalance === false) continue;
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
  readonly loans: Moves;
  readonly repaid: Money;
  readonly saved: Money;
  readonly result: Money;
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
  const repaid = subtractMoney(loans.into, loans.outOf);
  const sums = { income: sumMoney(base, income), expenses: sumMoney(base, expenses) };
  return {
    ...sums,
    loans,
    repaid,
    saved: subtractMoney(savings.into, savings.outOf),
    result: sumMoney(base, [sums.income, negate(sums.expenses), negate(repaid)]),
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
    result: {
      total: now.result,
      inSavings: now.saved,
      onAccounts: subtractMoney(now.result, now.saved),
    },
  };
}

/**
 * The last day of the month before `month` to compare it with. While `month` is still running it is
 * the same day of the month (the previous month's last day when it is shorter), so five days are
 * compared with five days, not with a whole month. Null for a finished or future month: compare whole months.
 */
export function comparedThrough(month: Month, today: string): string | null {
  if (monthOf(today) !== month) return null;
  const previous = shiftMonth(month, -1);
  const last = shiftDate(monthRange(previous).to, -1);
  const same = `${previous}-${today.slice(8)}`;
  return same < last ? same : last;
}
