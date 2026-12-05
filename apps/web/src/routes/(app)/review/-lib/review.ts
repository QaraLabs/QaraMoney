import {
  monthBreakdown,
  rangeBreakdown,
  type AnalyticsContext,
  type Breakdown,
  type LargestTransaction,
  type MonthBreakdown,
} from "#/lib/breakdown.ts";
import { categoryOf, flowOf } from "#/lib/ledger.ts";
import { averageMoney, change, subtractMoney, type Money } from "#/lib/money.ts";
import { yearMonths } from "#/lib/month.ts";
import { netWorthOn, type NetWorth } from "#/lib/net-worth.ts";
import type { DateRange } from "#/lib/period.ts";
import { shiftDate, type RateNote } from "#/lib/rates.ts";
import type { Account } from "#/shared/api/zenmoney/accounts.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

// Year in review (DESIGN.md, Year in review): one calendar year told from the replica, against the
// year before. Every figure counts the way Breakdown and Trends do (`flowOf`): transfers, savings
// moves and debts are never income or expenses, a refund lowers its category's expenses, and each
// amount is converted at the rate of its own date. A year is 1 January to 31 December whatever day
// the user's months start on, and its months are calendar months.

/** The days a year covers and the days of the year before it is compared with. */
export interface YearSpan {
  readonly year: number;
  /** 1 January to 31 December, or to today while the year runs. */
  readonly range: DateRange;
  /** The year before, to the same day while this one runs, so a part of a year meets a part. */
  readonly previous: DateRange;
  /** The year is still running: it and its comparison stop at today's date. */
  readonly partial: boolean;
}

export function yearSpan(year: number, today: string): YearSpan {
  const from = `${year}-01-01`;
  const next = `${year + 1}-01-01`;
  const partial = today < next;
  const tomorrow = shiftDate(today, 1);
  // 29 February has no day a year before; 28 February stands in
  const sameDay = `${year - 1}${today.slice(4) === "-02-29" ? "-02-28" : today.slice(4)}`;
  return {
    year,
    range: { from, to: partial ? tomorrow : next },
    previous: { from: `${year - 1}-01-01`, to: partial ? shiftDate(sameDay, 1) : from },
    partial,
  };
}

export interface TopPayee {
  /** As first written. */
  readonly payee: string;
  /** The payee record its expenses name, when any does: where its logo is read from. */
  readonly merchant: string | null;
  /** Net of refunds, as Breakdown counts it. */
  readonly total: Money;
  /** Purchases there, refunds left out. */
  readonly purchases: number;
  readonly average: Money | null;
  readonly transactionIds: readonly string[];
  readonly rates: RateNote;
}

export interface WorthChange {
  /** The evening before the span's first day. */
  readonly start: NetWorth;
  /** The span's last day. */
  readonly end: NetWorth;
}

export interface YearReview {
  readonly span: YearSpan;
  /** By top-level category, against the year before. */
  readonly income: Breakdown;
  readonly expense: Breakdown;
  /** Income per calendar month by category, every month of the year. */
  readonly incomeMonths: readonly MonthBreakdown[];
  /** Income minus expenses, this year and the year before. */
  readonly kept: Money;
  readonly previousKept: Money;
  readonly keptChange: number | null;
  /** The payee spent at most, null when no expense named one. */
  readonly topPayee: TopPayee | null;
  /** The year's largest expenses. */
  readonly largest: readonly LargestTransaction[];
  /** Income and expenses (refunds too) with no category. */
  readonly uncategorised: number;
  readonly worth: WorthChange;
  readonly previousWorth: WorthChange;
}

const LARGEST = 6;

export function yearReview(
  transactions: readonly Transaction[],
  accounts: readonly Account[],
  span: YearSpan,
  ctx: AnalyticsContext,
): YearReview {
  // the year's months are calendar months, whatever day the user's months start on
  const calendar: AnalyticsContext = { ...ctx, monthStartDay: 1 };
  const { range, previous } = span;
  const income = rangeBreakdown(transactions, range, previous, "income", "category", calendar);
  const expense = rangeBreakdown(transactions, range, previous, "expense", "category", calendar, {
    largestLimit: LARGEST,
  });
  const kept = subtractMoney(income.total, expense.total);
  const previousKept = subtractMoney(income.previous, expense.previous);

  const byId = new Map(transactions.map((t) => [t.id, t]));
  const payees = rangeBreakdown(transactions, range, previous, "expense", "payee", calendar);
  const top = payees.groups.find((g) => g.key !== "" && g.total.units > 0);
  const purchases =
    top?.transactionIds.filter((id) => {
      const t = byId.get(id);
      return t !== undefined && flowOf(t, ctx.accountsById, ctx.tagsById)?.refund === false;
    }).length ?? 0;

  let uncategorised = 0;
  for (const t of transactions) {
    if (t.date < range.from || t.date >= range.to) continue;
    if (flowOf(t, ctx.accountsById, ctx.tagsById) === null) continue;
    if (categoryOf(t, ctx.tagsById) === undefined) uncategorised++;
  }

  // the evening before each span, and each span's last day, in date order
  const dates = [
    shiftDate(previous.from, -1),
    shiftDate(previous.to, -1),
    shiftDate(range.from, -1),
    shiftDate(range.to, -1),
  ];
  const [prevStart, prevEnd, start, end] = netWorthOn(accounts, transactions, dates, ctx.rates);
  if (!prevStart || !prevEnd || !start || !end) throw new Error("net worth for every date");

  return {
    span,
    income,
    expense,
    incomeMonths: yearMonths(span.year).map((month) =>
      monthBreakdown(transactions, month, "income", "category", calendar),
    ),
    kept,
    previousKept,
    keptChange: change(kept, previousKept),
    topPayee:
      top?.payee == null
        ? null
        : {
            payee: top.payee,
            merchant:
              top.transactionIds.map((id) => byId.get(id)?.merchant).find((id) => id != null) ??
              null,
            total: top.total,
            purchases,
            average: averageMoney(top.total, purchases),
            transactionIds: top.transactionIds,
            rates: top.rates,
          },
    largest: expense.largest,
    uncategorised,
    worth: { start, end },
    previousWorth: { start: prevStart, end: prevEnd },
  };
}
