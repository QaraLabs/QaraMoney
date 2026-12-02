// The one money module. Every amount is an integer count of 1/10000 of the major unit (ZenMoney amounts have at most
// 4 decimals), so sums are exact integer additions and never touch float rounding (safe up to ~9e11 major units).
// An amount always travels with its instrument; amounts of different instruments are never added, and converting is
// explicit and reports the rate and the date of that rate.
//
// This module is structural on purpose: it reads only the few instrument and transaction fields it needs, so it does
// not depend on the API layer.

/** Integer 1/10000 units of the major unit. */
export type Units = number;
export const SCALE = 10_000;

/** ZenMoney instrument id (USD 1, RUB 2, EUR 3, KZT 10543, ...). */
export type InstrumentId = number;

export interface Money {
  readonly units: Units;
  readonly instrument: InstrumentId;
}

/** What conversion needs from an instrument row. `rate` is the price of one unit in RUB, as ZenMoney stores it. */
export interface Rate {
  readonly id: InstrumentId;
  readonly rate: number;
  /** Unix seconds of the instrument row's last change: the date of its rate. */
  readonly changed: number;
}

/** What formatting needs from an instrument row. */
export interface CurrencyInfo {
  /** ISO 4217 code for real currencies; some ZenMoney instruments use other codes (USDT). */
  readonly shortTitle: string;
}

export class CurrencyMismatchError extends Error {
  readonly expected: InstrumentId;
  readonly actual: InstrumentId;
  constructor(expected: InstrumentId, actual: InstrumentId) {
    super(
      `Cannot add instrument ${actual} to a sum in instrument ${expected} without converting it`,
    );
    this.name = "CurrencyMismatchError";
    this.expected = expected;
    this.actual = actual;
  }
}

export class UnknownInstrumentError extends Error {
  readonly instrument: InstrumentId;
  constructor(instrument: InstrumentId) {
    super(`Unknown instrument ${instrument}`);
    this.name = "UnknownInstrumentError";
    this.instrument = instrument;
  }
}

// ---- units ----

/** Exact conversion of a ZenMoney JSON amount, through its decimal string. */
export function toUnits(amount: number): Units {
  const match = /^(-?)(\d+)(?:\.(\d{1,4}))?$/.exec(String(amount));
  // exponent form or more than 4 decimals never comes from ZenMoney; one rounding is still exact enough and not a sum
  if (!match) return Math.round(amount * SCALE);
  const units = Number(match[2]) * SCALE + Number((match[3] ?? "").padEnd(4, "0"));
  return match[1] ? -units : units;
}

/** Back to a JSON amount for the API; an integer divided by 10^4 prints as the exact decimal. */
export const fromUnits = (units: Units): number => units / SCALE;

/** Decimal string without float rounding, e.g. 124505000 -> '12450.5'. */
export function toDecimalString(units: Units): string {
  const abs = Math.abs(units);
  const fraction = String(abs % SCALE)
    .padStart(4, "0")
    .replace(/0+$/, "");
  return `${units < 0 ? "-" : ""}${Math.trunc(abs / SCALE)}${fraction ? `.${fraction}` : ""}`;
}

/**
 * User input to units: '1 234,56', '1234.56', '1,234.56', '1.234,56'. With both separators the last one is the
 * decimal point; a lone comma is a decimal comma. The sign is ignored (the editor's tab gives the direction).
 * Null when it is not a number or has more than 4 decimals.
 */
export function parseAmount(input: string): Units | null {
  let s = input.replace(/[\s  '’]/g, "").replace(/^[+\-−]/, "");
  const dec = Math.max(s.lastIndexOf("."), s.lastIndexOf(","));
  const separator = s[dec];
  // the same separator twice ('1,234,567') is grouping, not a decimal point
  if (separator !== undefined && s.indexOf(separator) !== dec) s = s.replaceAll(separator, "");
  else if (separator !== undefined)
    s = `${s.slice(0, dec).replace(/[.,]/g, "")}.${s.slice(dec + 1)}`;
  const match = /^(\d*)(?:\.(\d{0,4}))?$/.exec(s);
  if (!match || (!match[1] && !match[2])) return null;
  return Number(match[1] || 0) * SCALE + Number((match[2] ?? "").padEnd(4, "0"));
}

// ---- money ----

/** A ZenMoney JSON amount with its instrument. */
export const money = (amount: number, instrument: InstrumentId): Money => ({
  units: toUnits(amount),
  instrument,
});

export const negate = (value: Money): Money => ({
  units: -value.units,
  instrument: value.instrument,
});

/**
 * Sum in one instrument. Throws CurrencyMismatchError for any item in another instrument: a total that mixes
 * currencies is a bug, so it fails loudly instead of skipping. Convert first (see `convert`).
 */
export function sumMoney(instrument: InstrumentId, items: Iterable<Money>): Money {
  let units = 0;
  for (const item of items) {
    if (item.instrument !== instrument)
      throw new CurrencyMismatchError(instrument, item.instrument);
    units += item.units;
  }
  return { units, instrument };
}

export interface Conversion {
  /** The amount in the target instrument. */
  readonly money: Money;
  /** The native amount it came from. */
  readonly source: Money;
  /** Target units per source unit (display only; the conversion itself goes through the RUB prices). */
  readonly rate: number;
  /**
   * Unix seconds the rate is from: the older `changed` of the two instruments, skipping the RUB base (its price is
   * fixed at 1, so its row does not age). Null when nothing was converted. ZenMoney keeps only current rates, so a
   * converted past amount uses today's rate; the UI shows this date next to it.
   */
  readonly rateDate: number | null;
}

/**
 * Converts between instruments with ZenMoney rates: amount_to = amount_from * rate_from / rate_to, rounded once to
 * whole units. Sum converted units, never floats.
 */
export function convert(
  value: Money,
  to: InstrumentId,
  rates: ReadonlyMap<InstrumentId, Rate>,
): Conversion {
  if (value.instrument === to) return { money: value, source: value, rate: 1, rateDate: null };
  const from = rates.get(value.instrument);
  if (!from) throw new UnknownInstrumentError(value.instrument);
  const target = rates.get(to);
  if (!target) throw new UnknownInstrumentError(to);
  const dated = [from, target].filter((r) => r.rate !== 1).map((r) => r.changed);
  return {
    money: { units: Math.round((value.units * from.rate) / target.rate), instrument: to },
    source: value,
    rate: from.rate / target.rate,
    rateDate: dated.length > 0 ? Math.min(...dated) : null,
  };
}

/** Converts every item to `to` (one rounding each) and sums the integers. */
export function sumConverted(
  to: InstrumentId,
  items: Iterable<Money>,
  rates: ReadonlyMap<InstrumentId, Rate>,
): Money {
  let units = 0;
  for (const item of items) units += convert(item, to, rates).money.units;
  return { units, instrument: to };
}

// ---- formatting ----

export interface FormatOptions {
  /** 'negative' (default): only negatives get U+2212. 'always': positives also get '+', as income does. */
  readonly sign?: "negative" | "always";
  /** Lists hide minor units of whole amounts above 10 000 (DESIGN.md, Amounts). */
  readonly hideWholeMinor?: boolean;
}

/** A formatted amount in pieces, so the UI can draw minor units fainter. Joined in order they read as one string. */
export interface MoneyParts {
  /** '', '+' or '−' (U+2212). */
  readonly sign: string;
  /** Currency symbol and its spacing when the locale puts it first, else ''. */
  readonly prefix: string;
  /** Whole part with grouping. */
  readonly integer: string;
  /** Decimal separator and minor digits, or '' when hidden. */
  readonly fraction: string;
  /** Spacing and currency when the locale puts it last, else ''. */
  readonly suffix: string;
}

const MINUS = "−";
/** DESIGN.md: a space groups thousands in every locale; no-break so an amount never wraps. */
const GROUP = " ";
const WHOLE_THRESHOLD = 10_000 * SCALE;

const formatters = new Map<string, Intl.NumberFormat>();

/** A currency formatter, or a plain 2-decimal one for codes Intl rejects (USDT and other non-ISO instruments). */
function formatterFor(locale: string, code: string): { format: Intl.NumberFormat; iso: boolean } {
  const key = `${locale}|${code}`;
  const cached = formatters.get(key);
  if (cached) return { format: cached, iso: cached.resolvedOptions().style === "currency" };
  let format: Intl.NumberFormat;
  try {
    format = new Intl.NumberFormat(locale, {
      style: "currency",
      currency: code,
      currencyDisplay: "narrowSymbol",
      signDisplay: "never",
    });
  } catch {
    format = new Intl.NumberFormat(locale, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
      signDisplay: "never",
    });
  }
  formatters.set(key, format);
  return { format, iso: format.resolvedOptions().style === "currency" };
}

/** Rounds half away from zero to `digits` decimals in integer arithmetic. */
function roundUnits(units: Units, digits: number): Units {
  const step = 10 ** Math.max(0, 4 - digits);
  return Math.sign(units) * Math.round(Math.abs(units) / step) * step;
}

/**
 * Locale-aware parts of an amount. `locale` comes from the i18n layer; there is no global locale.
 * Negative amounts get U+2212, not a hyphen. Codes that Intl does not know as currencies are shown after the number.
 */
export function formatMoneyParts(
  value: Money,
  currency: CurrencyInfo,
  locale: string,
  options: FormatOptions = {},
): MoneyParts {
  const { format, iso } = formatterFor(locale, currency.shortTitle);
  const digits = format.resolvedOptions().maximumFractionDigits ?? 2;
  const rounded = roundUnits(value.units, digits);
  const hideMinor =
    options.hideWholeMinor === true && Math.abs(rounded) > WHOLE_THRESHOLD && rounded % SCALE === 0;
  // rounded to the shown digits in integers first, so the float handed to Intl is the nearest to that decimal
  const parts = format.formatToParts(Math.abs(rounded) / SCALE);

  let prefix = "";
  let integer = "";
  let fraction = "";
  let suffix = "";
  let seenNumber = false;
  for (const part of parts) {
    switch (part.type) {
      case "integer":
        integer += part.value;
        seenNumber = true;
        break;
      case "group":
        integer += GROUP;
        break;
      case "decimal":
      case "fraction":
        if (!hideMinor) fraction += part.value;
        break;
      default:
        // currency and literal spacing: before the number or after it
        if (seenNumber) suffix += part.value;
        else prefix += part.value;
    }
  }
  if (!iso) suffix += `${GROUP}${currency.shortTitle}`;
  const sign = rounded < 0 ? MINUS : rounded > 0 && options.sign === "always" ? "+" : "";
  return { sign, prefix, integer, fraction, suffix };
}

/** The same as `formatMoneyParts`, joined. */
export function formatMoney(
  value: Money,
  currency: CurrencyInfo,
  locale: string,
  options: FormatOptions = {},
): string {
  const p = formatMoneyParts(value, currency, locale, options);
  return `${p.sign}${p.prefix}${p.integer}${p.fraction}${p.suffix}`;
}

// ---- classification ----

/** Income and expense touch one account; transfers and debts move money between two. A transfer is never income or expense. */
export type TransactionKind = "income" | "expense" | "transfer" | "debt";

interface Legs {
  readonly incomeAccount: string | null;
  readonly outcomeAccount: string | null;
  readonly income: number;
  readonly outcome: number;
  readonly incomeInstrument: InstrumentId;
  readonly outcomeInstrument: InstrumentId;
}

/**
 * By shape: one account on both legs = income or expense; two accounts = transfer, or debt when one side is the
 * user's `debt` account (lending, borrowing and repaying are not income or expenses either).
 */
export function transactionKind(
  t: Legs,
  accounts: ReadonlyMap<string, { readonly type: string }>,
): TransactionKind {
  if (t.incomeAccount === t.outcomeAccount) return t.income > t.outcome ? "income" : "expense";
  const isDebt = (id: string | null) => id !== null && accounts.get(id)?.type === "debt";
  return isDebt(t.incomeAccount) || isDebt(t.outcomeAccount) ? "debt" : "transfer";
}

/** Both legs as Money. A cross-currency transfer shows both: `27 750 ₸ → 61,40 USDT`. */
export function transactionLegs(t: Legs): { readonly outcome: Money; readonly income: Money } {
  return {
    outcome: money(t.outcome, t.outcomeInstrument),
    income: money(t.income, t.incomeInstrument),
  };
}
