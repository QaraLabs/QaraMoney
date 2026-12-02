import { balanceHistory, flowOf } from "#/lib/ledger.ts";
import { subtractMoney, sumMoney, type Money } from "#/lib/money.ts";
import { monthRange, shiftMonth, type Month } from "#/lib/month.ts";
import {
  convertAt,
  eachDay,
  noteOf,
  sampleDates,
  sampleStep,
  shiftDate,
  type RateNote,
  type RateTable,
  type Valued,
} from "#/lib/rates.ts";
import {
  ACCOUNT_GROUPS,
  accountGroup,
  type Account,
  type AccountGroup,
} from "#/shared/api/zenmoney/accounts.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

import type { AnalyticsContext } from "#/lib/breakdown.ts";

// Analytics, Trends tab (DESIGN.md, Analytics): net worth by month stacked by account group, income against
// expenses per month with the amount kept, and balance history by day. Balances are rebuilt backwards from today's
// (`balanceHistory`, which documents the limits) and converted at the rate of their own date.

/** The months `first`..`last`, oldest first. */
export function monthsBetween(first: Month, last: Month): Month[] {
  const out: Month[] = [];
  for (let m = first; m <= last; m = shiftMonth(m, 1)) out.push(m);
  return out;
}

/** The day a month's balance is read on: its last day, or `today` for the current month. */
export const monthEnd = (month: Month, today: string): string => {
  const last = shiftDate(monthRange(month).to, -1);
  return last < today ? last : today;
};

/**
 * Rate dates for the Analytics screen over `first`..`last`: the period sampled as Savings does (weekly for a year),
 * from the day before the first month to the last month's end (or today). Month-end balances and every flow use the
 * nearest sample on or before their date, which names its date.
 */
export function analyticsSampling(
  first: Month,
  last: Month,
  today: string,
): { dates: string[]; step: number } {
  const start = shiftDate(monthRange(first).from, -1);
  const end = monthEnd(last, today);
  return { dates: sampleDates(start, end), step: sampleStep(start, end) };
}

// ---- net worth ----

export interface NetWorthMonth {
  readonly month: Month;
  /** The balances are at the end of this day. */
  readonly date: string;
  /** Converted value per account group, every group present (zero when empty). Loans and owed debts are negative. */
  readonly byGroup: ReadonlyMap<AccountGroup, Money>;
  readonly total: Money;
  readonly rates: RateNote;
}

/**
 * Net worth at each month's end, by account group (`accountGroup`: Cards and accounts, Savings, Debts, Loans).
 * Pass every account but service ones, archived too: an archived account still held money in the past.
 */
export function netWorthByMonth(
  accounts: readonly Account[],
  transactions: readonly Transaction[],
  months: readonly Month[],
  rates: RateTable,
  today: string,
): NetWorthMonth[] {
  const dates = months.map((m) => monthEnd(m, today));
  const history = balanceHistory(accounts, transactions, dates);
  return months.map((month, i) => {
    const date = dates[i] ?? today;
    const byGroup = new Map<AccountGroup, Money>(
      ACCOUNT_GROUPS.map((g) => [g, { units: 0, instrument: rates.base }]),
    );
    const used: Valued[] = [];
    for (const a of accounts) {
      const balance = history.get(a.id)?.[i];
      if (!balance || balance.units === 0) continue;
      const valued = convertAt(balance, date, rates);
      used.push(valued);
      const group = accountGroup(a);
      const sum = byGroup.get(group)?.units ?? 0;
      byGroup.set(group, { units: sum + valued.money.units, instrument: rates.base });
    }
    return {
      month,
      date,
      byGroup,
      total: sumMoney(rates.base, byGroup.values()),
      rates: noteOf(used),
    };
  });
}

// ---- income against expenses ----

export interface CashflowMonth {
  readonly month: Month;
  /** Income net of reversed income; drawn up. */
  readonly income: Money;
  /** Expenses net of refunds, positive; drawn down. */
  readonly expenses: Money;
  /** Income minus expenses: the line. */
  readonly kept: Money;
  readonly rates: RateNote;
}

/** Income and expenses per month, refunds netted as in Breakdown; transfers and savings moves never count. */
export function cashflowByMonth(
  transactions: readonly Transaction[],
  months: readonly Month[],
  ctx: AnalyticsContext,
): CashflowMonth[] {
  const base = ctx.rates.base;
  const byMonth = new Map<string, { income: Valued[]; expenses: Valued[] }>(
    months.map((m) => [m, { income: [], expenses: [] }]),
  );
  for (const t of transactions) {
    const bucket = byMonth.get(t.date.slice(0, 7));
    if (!bucket) continue;
    const flow = flowOf(t, ctx.accountsById, ctx.tagsById);
    if (flow === null) continue;
    const valued = convertAt(flow.amount, t.date, ctx.rates);
    (flow.side === "income" ? bucket.income : bucket.expenses).push(valued);
  }
  return months.map((month) => {
    const { income: incomes = [], expenses: spent = [] } = byMonth.get(month) ?? {};
    const income = sumMoney(
      base,
      incomes.map((v) => v.money),
    );
    const expenses = sumMoney(
      base,
      spent.map((v) => v.money),
    );
    return {
      month,
      income,
      expenses,
      kept: subtractMoney(income, expenses),
      rates: noteOf([...incomes, ...spent]),
    };
  });
}

// ---- balance history ----

export interface BalanceRow {
  /** The group name for an overall row, the account id otherwise. */
  readonly key: string;
  readonly kind: "group" | "account";
  readonly group: AccountGroup;
  readonly account: Account | null;
  /** Native balance per day; null for an overall row, which mixes currencies. */
  readonly native: readonly Money[] | null;
  /** Converted value per day, aligned with `dates`. */
  readonly values: readonly Money[];
  readonly rates: RateNote;
}

export interface BalanceHistoryRows {
  /** Every day of the period. */
  readonly dates: readonly string[];
  /** Cards and accounts overall, savings overall, then one row per account of those groups and loans. */
  readonly rows: readonly BalanceRow[];
}

/**
 * Daily balances for `from`..`to` (exclusive `to`) for the shared-crosshair rows. Debts are left out: the debt
 * account is a ledger of people, not a balance to watch. Accounts that held nothing all period are left out.
 */
export function balanceHistoryRows(
  accounts: readonly Account[],
  transactions: readonly Transaction[],
  period: { readonly from: string; readonly to: string },
  rates: RateTable,
): BalanceHistoryRows {
  const dates = eachDay(period.from, shiftDate(period.to, -1));
  const tracked = accounts.filter((a) => accountGroup(a) !== "debts");
  const history = balanceHistory(tracked, transactions, dates);
  const zero: Money = { units: 0, instrument: rates.base };

  const accountRows: BalanceRow[] = tracked.flatMap((account) => {
    const native = history.get(account.id) ?? [];
    if (native.every((m) => m.units === 0)) return [];
    const valued = native.map((m, i) => convertAt(m, dates[i] ?? "", rates));
    return [
      {
        key: account.id,
        kind: "account",
        group: accountGroup(account),
        account,
        native,
        values: valued.map((v) => v.money),
        rates: noteOf(valued.filter((v) => v.source.units !== 0)),
      },
    ];
  });
  accountRows.sort(
    (a, b) =>
      ACCOUNT_GROUPS.indexOf(a.group) - ACCOUNT_GROUPS.indexOf(b.group) ||
      (a.account?.title ?? "").localeCompare(b.account?.title ?? ""),
  );

  const overall = (group: AccountGroup): BalanceRow => {
    const members = accountRows.filter((r) => r.group === group);
    return {
      key: group,
      kind: "group",
      group,
      account: null,
      native: null,
      values: dates.map((_, i) =>
        sumMoney(
          rates.base,
          members.map((r) => r.values[i] ?? zero),
        ),
      ),
      rates: noteOf(members.map((r) => r.rates)),
    };
  };
  return { dates, rows: [overall("accounts"), overall("savings"), ...accountRows] };
}

/** The spans the Trends tab offers. */
export const TREND_RANGES = ["1Y", "3Y", "All"] as const;
export type TrendRange = (typeof TREND_RANGES)[number];

/**
 * The months a range covers, ending with `last` (the current month): 12 or 36 of them, or every
 * month from the first one with a transaction. Never fewer than one.
 */
export function trendMonths(range: TrendRange, last: Month, first: Month | null): Month[] {
  const start =
    range === "All"
      ? first !== null && first < last
        ? first
        : last
      : shiftMonth(last, range === "1Y" ? -11 : -35);
  return monthsBetween(start, last);
}
