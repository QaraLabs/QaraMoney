import { balanceHistory, isSavingsAccount } from "#/lib/ledger.ts";
import {
  change,
  negate,
  ratio,
  subtractMoney,
  sumMoney,
  transactionLegs,
  type InstrumentId,
  type Money,
} from "#/lib/money.ts";
import {
  convertAt,
  NO_RATES,
  noteOf,
  sampleDates,
  sampleStep,
  shiftDate,
  type RateNote,
  type RateSource,
  type RateTable,
  type Valued,
} from "#/lib/rates.ts";
import type { Account } from "#/shared/api/zenmoney/accounts.ts";
import type { Tag } from "#/shared/api/zenmoney/tags.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

// The Savings screen's numbers (DESIGN.md, Savings): how much is saved, where it came from and where it went, all
// in one display currency at historical daily rates. The display currency is the rate table's base.
//
// Each transaction that touches the savings set S falls in one bucket (docs: Savings decomposition):
//
// | Shape                                          | Bucket                                             |
// | ---------------------------------------------- | -------------------------------------------------- |
// | income account in S, outcome account not      | contribution                                       |
// | outcome account in S, income account not      | withdrawal                                         |
// | both in S, different accounts                 | internal: no bucket; a currency spread is FX change |
// | one account in S, income only                 | interest (see `isInterest`), else other income     |
// | one account in S, outcome only                | direct expense                                     |
//
// Lending from or repaying into savings has the same shape as a transfer and is bucketed by the same rule.
// Each amount is valued on its own date. A cross-currency transfer with one leg in the display currency is valued by
// that leg (the rate the transfer implies), not the market rate. Exchange-rate change is the residual: closing value
// minus opening value minus every other bucket, so the waterfall adds up exactly in integer units.

/** Inclusive `from`, exclusive `to` ('YYYY-MM-DD'), as `monthRange` gives. */
export interface Period {
  readonly from: string;
  readonly to: string;
}

export interface SavingsInput {
  /** Every account, archived too; service accounts left out. */
  readonly accounts: readonly Account[];
  readonly transactions: readonly Transaction[];
  /** The savings set: `defaultSavingsIds`, or the user's own choice on this device. */
  readonly savingsIds: ReadonlySet<string>;
  /** Categories that mark income as interest: `interestTagIds`, or the user's own choice. */
  readonly interestTags: ReadonlySet<string>;
  readonly period: Period;
  /** Rates in the display currency, fetched for `savingsSampling(period).dates`. */
  readonly rates: RateTable;
}

/**
 * The accounts panel's Savings group (`accountGroup`): accounts marked as savings, and deposits; never the debt
 * account. One rule, so the panel and this screen always count the same accounts.
 */
export function defaultSavingsIds(accounts: Iterable<Account>): Set<string> {
  const ids = new Set<string>();
  for (const a of accounts) if (isSavingsAccount(a)) ids.add(a.id);
  return ids;
}

const INTEREST_TITLE = /interest|процент|%/i;

/**
 * Categories whose title says interest ('Interest', 'Проценты', 'Проценты по вкладу', '% on deposit') and their
 * subcategories. ZenMoney has no interest flag on a category, so the title is the only hint; the UI may let the user
 * pick others.
 */
export function interestTagIds(tags: Iterable<Tag>): Set<string> {
  const list = [...tags];
  const top = new Set(list.filter((t) => INTEREST_TITLE.test(t.title)).map((t) => t.id));
  return new Set(
    list.filter((t) => top.has(t.id) || (t.parent !== null && top.has(t.parent))).map((t) => t.id),
  );
}

/**
 * Interest: income on one savings account that is a deposit with a positive rate (anything a deposit earns is its
 * interest), or whose category is one of `interestTags`. Any other income there is "other income".
 */
export function isInterest(
  t: Transaction,
  account: Account | undefined,
  interestTags: ReadonlySet<string>,
): boolean {
  if (account?.type === "deposit" && (account.percent ?? 0) > 0) return true;
  const category = t.tag?.[0];
  return category !== undefined && interestTags.has(category);
}

export type SavingsFlow =
  | "contribution"
  | "withdrawal"
  | "internal"
  | "interest"
  | "other-income"
  | "expense";

/** The bucket of one transaction, or null when it does not touch the savings set (or is deleted). */
export function savingsFlowOf(
  t: Transaction,
  savingsIds: ReadonlySet<string>,
  accountsById: ReadonlyMap<string, Account>,
  interestTags: ReadonlySet<string>,
): SavingsFlow | null {
  if (t.deleted) return null;
  const into = t.incomeAccount !== null && savingsIds.has(t.incomeAccount);
  const outOf = t.outcomeAccount !== null && savingsIds.has(t.outcomeAccount);
  if (!into && !outOf) return null;
  if (t.incomeAccount === t.outcomeAccount) {
    if (t.income > t.outcome)
      return isInterest(t, accountsById.get(t.incomeAccount ?? ""), interestTags)
        ? "interest"
        : "other-income";
    return "expense";
  }
  if (into && outOf) return "internal";
  return into ? "contribution" : "withdrawal";
}

/** A transaction's effect on the savings set in the display currency, signed: positive adds to savings. */
export interface SavingsEntry extends Valued {
  readonly transaction: Transaction;
  readonly flow: Exclude<SavingsFlow, "internal">;
  /** The savings account the money moved on. */
  readonly account: string;
  /** For a contribution or withdrawal: the account on the other side. */
  readonly otherAccount: string | null;
  /** The leg on the other side, positive; null for income and expenses. */
  readonly counter: Money | null;
}

function entryOf(t: Transaction, flow: SavingsEntry["flow"], rates: RateTable): SavingsEntry {
  const legs = transactionLegs(t);
  const intoSavings = flow === "contribution" || flow === "interest" || flow === "other-income";
  const native = intoSavings ? legs.income : negate(legs.outcome);
  const account = (intoSavings ? t.incomeAccount : t.outcomeAccount) ?? "";
  const transfer = flow === "contribution" || flow === "withdrawal";
  const counter = transfer ? (intoSavings ? legs.outcome : legs.income) : null;
  const base = { transaction: t, flow, account, counter };
  const other = transfer ? ((intoSavings ? t.outcomeAccount : t.incomeAccount) ?? null) : null;
  // the rate a cross-currency transfer implies beats the market rate: it is what the user actually got
  if (
    counter !== null &&
    native.instrument !== rates.base &&
    counter.instrument === rates.base &&
    native.units !== 0
  ) {
    return {
      ...base,
      otherAccount: other,
      money: { units: Math.sign(native.units) * counter.units, instrument: rates.base },
      source: native,
      rate: counter.units / Math.abs(native.units),
      rateDate: t.date,
      rateSource: "transfer",
    };
  }
  return { ...base, otherAccount: other, ...convertAt(native, t.date, rates) };
}

const inPeriod = (t: Transaction, period: Period) => t.date >= period.from && t.date < period.to;

/** Every live transaction of the period that touches the set, valued; internal transfers apart. */
function classify(input: SavingsInput): {
  entries: SavingsEntry[];
  internal: Transaction[];
} {
  const accountsById = new Map(input.accounts.map((a) => [a.id, a]));
  const entries: SavingsEntry[] = [];
  const internal: Transaction[] = [];
  for (const t of input.transactions) {
    if (!inPeriod(t, input.period)) continue;
    const flow = savingsFlowOf(t, input.savingsIds, accountsById, input.interestTags);
    if (flow === null) continue;
    if (flow === "internal") internal.push(t);
    else entries.push(entryOf(t, flow, input.rates));
  }
  entries.sort((a, b) => a.transaction.date.localeCompare(b.transaction.date));
  return { entries, internal };
}

// ---- sampling ----

/**
 * The dates the period is drawn and valued on: from the day before `from` (the opening balance) to the day before
 * `to` (the closing balance), sampled by `sampleDates`. Request rates for exactly these dates with this step.
 */
export function savingsSampling(period: Period): { dates: string[]; step: number } {
  const first = shiftDate(period.from, -1);
  const last = shiftDate(period.to, -1);
  return { dates: sampleDates(first, last), step: sampleStep(first, last) };
}

/** The periods the headline offers (DESIGN.md, Segmented control). */
export const SAVINGS_PERIODS = ["1M", "3M", "YTD", "1Y", "All"] as const;
export type SavingsPeriod = (typeof SAVINGS_PERIODS)[number];

/** The same day `months` months earlier, the day clamped to that month's length (Mar 31 → Feb 28). */
function monthsBefore(date: string, months: number): string {
  const [y = 1970, m = 1, d = 1] = date.split("-").map(Number);
  const index = y * 12 + (m - 1) - months;
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${String(month).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
}

/**
 * The dates a period covers, ending with `today`. 1M, 3M and 1Y open the day after the same date that many months
 * back, so the opening balance is read on that date: a year to 2 Dec 2026 opens at the balance of 2 Dec 2025. YTD
 * opens on 1 January; All on the first day anything touched the set (`firstSavingsDate`), or today.
 */
export function savingsPeriod(key: SavingsPeriod, today: string, first: string | null): Period {
  const to = shiftDate(today, 1);
  const months = { "1M": 1, "3M": 3, "1Y": 12 } as const;
  if (key === "YTD") return { from: `${today.slice(0, 4)}-01-01`, to };
  if (key === "All") return { from: first !== null && first < today ? first : today, to };
  return { from: shiftDate(monthsBefore(today, months[key]), 1), to };
}

/** The first day anything touched the set: `from` of the All period; null when nothing did. */
export function firstSavingsDate(
  transactions: readonly Transaction[],
  savingsIds: ReadonlySet<string>,
): string | null {
  let first: string | null = null;
  for (const t of transactions) {
    if (t.deleted) continue;
    if (!savingsIds.has(t.incomeAccount ?? "") && !savingsIds.has(t.outcomeAccount ?? "")) continue;
    if (first === null || t.date < first) first = t.date;
  }
  return first;
}

// ---- series ----

export interface SavingsPoint {
  /** The balances are at the end of this day. */
  readonly date: string;
  readonly total: Money;
  /** Converted value per savings account. */
  readonly byAccount: ReadonlyMap<string, Money>;
  /** Native balance per savings account. */
  readonly native: ReadonlyMap<string, Money>;
  /** Converted value per currency: the accounts held in it, summed. */
  readonly byCurrency: ReadonlyMap<InstrumentId, Money>;
  /**
   * The dashed line: the opening value plus everything put in minus everything taken out up to this day
   * (contributions, other income, withdrawals, direct expenses), each at its own date's value. `total - contributed`
   * is growth nobody deposited: interest and exchange-rate change.
   */
  readonly contributed: Money;
  readonly rates: RateNote;
}

export interface SavingsSeries {
  /** The display currency. */
  readonly currency: InstrumentId;
  /** The savings accounts, largest closing value first. */
  readonly accounts: readonly Account[];
  /** Currencies held, largest closing value first. */
  readonly currencies: readonly InstrumentId[];
  /** One point per sampled date; the first is the opening balance, the last the closing one. */
  readonly points: readonly SavingsPoint[];
}

function valueAt(
  accounts: readonly Account[],
  history: ReadonlyMap<string, readonly Money[]>,
  index: number,
  date: string,
  rates: RateTable,
) {
  const byAccount = new Map<string, Money>();
  const native = new Map<string, Money>();
  const byCurrency = new Map<InstrumentId, Money>();
  const used: Valued[] = [];
  for (const a of accounts) {
    const balance = history.get(a.id)?.[index] ?? { units: 0, instrument: a.instrument };
    const valued = convertAt(balance, date, rates);
    if (balance.units !== 0) used.push(valued);
    native.set(a.id, balance);
    byAccount.set(a.id, valued.money);
    const sum = byCurrency.get(a.instrument)?.units ?? 0;
    byCurrency.set(a.instrument, { units: sum + valued.money.units, instrument: rates.base });
  }
  const total = sumMoney(rates.base, byAccount.values());
  return { byAccount, native, byCurrency, total, rates: noteOf(used) };
}

export function savingsSeries(input: SavingsInput): SavingsSeries {
  const { rates } = input;
  const accounts = input.accounts.filter((a) => input.savingsIds.has(a.id));
  const { dates } = savingsSampling(input.period);
  const history = balanceHistory(accounts, input.transactions, dates);
  const { entries } = classify(input);
  const deposits = entries.filter((e) => e.flow !== "interest");

  let next = 0;
  let contributed = 0;
  const points = dates.map((date, i): SavingsPoint => {
    const value = valueAt(accounts, history, i, date, rates);
    if (i === 0) contributed = value.total.units;
    for (; next < deposits.length && (deposits[next]?.transaction.date ?? "") <= date; next++)
      contributed += deposits[next]?.money.units ?? 0;
    return { date, ...value, contributed: { units: contributed, instrument: rates.base } };
  });

  const closing = points.at(-1);
  const closingOf = (id: string) => closing?.byAccount.get(id)?.units ?? 0;
  const currencyTotal = (c: InstrumentId) => closing?.byCurrency.get(c)?.units ?? 0;
  return {
    currency: rates.base,
    accounts: [...accounts].sort(
      (a, b) => closingOf(b.id) - closingOf(a.id) || a.title.localeCompare(b.title),
    ),
    currencies: [...new Set(accounts.map((a) => a.instrument))].sort(
      (a, b) => currencyTotal(b) - currencyTotal(a),
    ),
    points,
  };
}

// ---- headline and accounts ----

export interface SavingsHeadline {
  readonly total: Money;
  /** Closing minus opening value. */
  readonly change: Money;
  /** Relative change for the delta pill; null when the period opened at zero. */
  readonly changeRatio: number | null;
  readonly rates: RateNote;
}

export function savingsHeadline(series: SavingsSeries): SavingsHeadline {
  const zero = { units: 0, instrument: series.currency };
  const opening = series.points[0]?.total ?? zero;
  const closing = series.points.at(-1)?.total ?? zero;
  return {
    total: closing,
    change: subtractMoney(closing, opening),
    changeRatio: change(closing, opening),
    rates: series.points.at(-1)?.rates ?? NO_RATES,
  };
}

export interface SavingsAccountRow {
  readonly account: Account;
  /** At the end of the period. */
  readonly native: Money;
  readonly value: Money;
  /** Of the total savings value; null when the total is zero. */
  readonly share: number | null;
  /** Converted value change over the period, exchange-rate change included. */
  readonly change: Money;
  readonly changeRatio: number | null;
  /** Native balance change over the period. */
  readonly nativeChange: Money;
  /** Converted value at each point of the series. */
  readonly sparkline: readonly Money[];
  readonly rates: RateNote;
}

/**
 * One row per savings account, largest value first. An account that held nothing during the whole period (an
 * emptied, archived deposit) is left out.
 */
export function savingsAccounts(series: SavingsSeries, rates: RateTable): SavingsAccountRow[] {
  const first = series.points[0];
  const last = series.points.at(-1);
  if (!first || !last) return [];
  return series.accounts.flatMap((account) => {
    const sparkline = series.points.map(
      (p) => p.byAccount.get(account.id) ?? { units: 0, instrument: series.currency },
    );
    const natives = series.points.map(
      (p) => p.native.get(account.id) ?? { units: 0, instrument: account.instrument },
    );
    if (natives.every((n) => n.units === 0)) return [];
    const value = sparkline.at(-1) ?? { units: 0, instrument: series.currency };
    const opening = sparkline[0] ?? value;
    const native = natives.at(-1) ?? { units: 0, instrument: account.instrument };
    const nativeOpening = natives[0] ?? native;
    return [
      {
        account,
        native,
        value,
        share: ratio(value, last.total),
        change: subtractMoney(value, opening),
        changeRatio: change(value, opening),
        nativeChange: subtractMoney(native, nativeOpening),
        sparkline,
        rates: noteOf([convertAt(native, last.date, rates)]),
      },
    ];
  });
}

// ---- waterfall ----

/** The bars between opening and closing, in this order. */
export const WATERFALL_KINDS = [
  "contributions",
  "withdrawals",
  "interest",
  "expenses",
  "other-income",
  "exchange-rate",
] as const;
export type WaterfallKind = (typeof WATERFALL_KINDS)[number];

export interface WaterfallBucket {
  readonly kind: WaterfallKind;
  /** Signed effect on savings: withdrawals and expenses are negative. */
  readonly value: Money;
  /**
   * The transactions behind the bar, oldest first. For exchange-rate change: the internal transfers between savings
   * accounts in different currencies, whose spread lands here; the rest of that bar is market movement.
   */
  readonly transactionIds: readonly string[];
  readonly rates: RateNote;
}

export interface SavingsWaterfall {
  readonly opening: { readonly value: Money; readonly date: string; readonly rates: RateNote };
  readonly closing: { readonly value: Money; readonly date: string; readonly rates: RateNote };
  /** Every kind of WATERFALL_KINDS, in that order, zero ones too. opening + Σ value = closing, exactly. */
  readonly buckets: readonly WaterfallBucket[];
  /** Transfers between two savings accounts: no bucket of their own. */
  readonly internalIds: readonly string[];
}

const BUCKET: Record<SavingsEntry["flow"], WaterfallKind> = {
  contribution: "contributions",
  withdrawal: "withdrawals",
  interest: "interest",
  expense: "expenses",
  "other-income": "other-income",
};

export function savingsWaterfall(input: SavingsInput): SavingsWaterfall {
  const { rates } = input;
  const accounts = input.accounts.filter((a) => input.savingsIds.has(a.id));
  const openingDate = shiftDate(input.period.from, -1);
  const closingDate = shiftDate(input.period.to, -1);
  const history = balanceHistory(accounts, input.transactions, [openingDate, closingDate]);
  const opening = valueAt(accounts, history, 0, openingDate, rates);
  const closing = valueAt(accounts, history, 1, closingDate, rates);
  const { entries, internal } = classify(input);

  const buckets = WATERFALL_KINDS.filter((k) => k !== "exchange-rate").map((kind) => {
    const items = entries.filter((e) => BUCKET[e.flow] === kind);
    return {
      kind,
      value: sumMoney(
        rates.base,
        items.map((e) => e.money),
      ),
      transactionIds: items.map((e) => e.transaction.id),
      rates: noteOf(items),
    };
  });
  const explained = sumMoney(rates.base, [opening.total, ...buckets.map((b) => b.value)]);
  const exchange: WaterfallBucket = {
    kind: "exchange-rate",
    value: subtractMoney(closing.total, explained),
    transactionIds: internal
      .filter((t) => t.incomeInstrument !== t.outcomeInstrument)
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((t) => t.id),
    rates: noteOf([opening.rates, closing.rates]),
  };
  return {
    opening: { value: opening.total, date: openingDate, rates: opening.rates },
    closing: { value: closing.total, date: closingDate, rates: closing.rates },
    buckets: [...buckets, exchange],
    internalIds: internal.map((t) => t.id),
  };
}

// ---- movements ----

export interface SavingsMovement {
  readonly id: string;
  readonly date: string;
  readonly kind: "contribution" | "withdrawal";
  readonly savingsAccount: string;
  readonly otherAccount: string | null;
  /** What arrived in or left the savings account, positive, in its currency. */
  readonly native: Money;
  /** The other leg, positive, in the other account's currency. */
  readonly counter: Money | null;
  /** `native` in the display currency, positive. */
  readonly value: Money;
  readonly rate: number;
  readonly rateDate: string | null;
  readonly rateSource: RateSource;
}

/** Every transfer into or out of the set in the period, newest first. Moves inside the set are not movements. */
export function savingsMovements(input: SavingsInput): SavingsMovement[] {
  return classify(input)
    .entries.filter(
      (e): e is SavingsEntry & { flow: "contribution" | "withdrawal" } =>
        e.flow === "contribution" || e.flow === "withdrawal",
    )
    .map((e) => ({
      id: e.transaction.id,
      date: e.transaction.date,
      kind: e.flow,
      savingsAccount: e.account,
      otherAccount: e.otherAccount,
      native: { units: Math.abs(e.source.units), instrument: e.source.instrument },
      counter: e.counter,
      value: { units: Math.abs(e.money.units), instrument: e.money.instrument },
      rate: e.rate,
      rateDate: e.rateDate,
      rateSource: e.rateSource,
    }))
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
}
