import { isoDate } from "./month.ts";
import {
  convertAtRate,
  UnknownInstrumentError,
  type CurrencyInfo,
  type InstrumentId,
  type Money,
  type Rate,
} from "./money.ts";

// Exchange rates by date, for screens that value the past (Savings, Analytics trends). ZenMoney keeps only today's
// rate per instrument, so historical rates come from a public daily rate set (`#/shared/api/rates`). This module is
// the pure part: the table those day sets build, the lookup of the rate for a date, conversion at that rate, and the
// sampling rule that decides which days are fetched at all.
//
// Every rate says where it came from. A historical rate names its own date. When there is none for a date (offline,
// a failed request, a date before the source's coverage, a currency the source does not list) the lookup falls back
// to ZenMoney's current rate and marks it `current`, so the UI can say that a point was valued at today's rate.
// Mixing the two silently would make an old balance look like it moved with the market.
//
// Dates are local calendar dates 'YYYY-MM-DD', as ZenMoney stores them.

/** The first day the rate source publishes (checked 2026-12-03; earlier dates answer 404). */
export const RATES_COVERAGE_START = "2024-03-02";

/**
 * How an amount reached the display currency. `same`: it was already in it. `transfer`: the rate a cross-currency
 * transfer implies (its two legs). `historical`: the market rate of `rateDate`. `current`: ZenMoney's current rate,
 * because no historical rate was available for that date.
 */
export type RateSource = "same" | "transfer" | "historical" | "current";

/** One day's rate set from the source: units of `code` per one unit of the base currency, codes in lowercase. */
export interface RatesDay {
  readonly date: string;
  readonly rates: ReadonlyMap<string, number>;
}

export interface RateTable {
  /** The instrument every rate is a price in: the display currency. */
  readonly base: InstrumentId;
  /** Dates that have a historical rate set, ascending. */
  readonly dates: readonly string[];
  /** Price of one unit of each instrument in `base`, by date. */
  readonly historical: ReadonlyMap<string, ReadonlyMap<InstrumentId, number>>;
  /** ZenMoney's current price in `base` and the date of that rate: the fallback. */
  readonly current: ReadonlyMap<InstrumentId, { readonly rate: number; readonly date: string }>;
  /** A historical rate older than this many days before the asked date is not used; the current one is. */
  readonly maxAgeDays: number;
}

export interface RateQuote {
  /** Units of the base per unit of the instrument; 1 for the base itself. */
  readonly rate: number;
  /** The date the rate is from; null for `same`. */
  readonly rateDate: string | null;
  readonly source: Exclude<RateSource, "transfer">;
}

/** The ISO code the rate source uses for an instrument, or null when it cannot be one (the source uses [a-z0-9]). */
export function rateCode(instrument: CurrencyInfo): string | null {
  const code = instrument.shortTitle.toLowerCase();
  return /^[a-z0-9]{2,10}$/.test(code) ? code : null;
}

/**
 * A rate table in `base` from fetched day sets and ZenMoney's instruments (for codes and current rates). Days whose
 * set lacks an instrument simply have no rate for it; `quoteAt` then looks further back or falls back.
 */
export function buildRateTable({
  base,
  instruments,
  days,
  maxAgeDays,
}: {
  readonly base: InstrumentId;
  readonly instruments: Iterable<Rate & CurrencyInfo>;
  readonly days: Iterable<RatesDay>;
  readonly maxAgeDays: number;
}): RateTable {
  const list = [...instruments];
  const baseRow = list.find((i) => i.id === base);
  const current = new Map<InstrumentId, { rate: number; date: string }>();
  if (baseRow) {
    for (const i of list) {
      // ZenMoney prices are in RUB, so the price in `base` is the ratio of the two. Its date is the older row's, as
      // in `convert`, skipping RUB whose fixed price of 1 does not age.
      const dated = [i, baseRow].filter((r) => r.rate !== 1).map((r) => r.changed);
      const changed = dated.length > 0 ? Math.min(...dated) : i.changed;
      current.set(i.id, {
        rate: i.rate / baseRow.rate,
        date: isoDate(new Date(changed * 1000)),
      });
    }
  }
  const historical = new Map<string, Map<InstrumentId, number>>();
  for (const day of days) {
    const prices = historical.get(day.date) ?? new Map<InstrumentId, number>();
    for (const i of list) {
      if (i.id === base) continue;
      const code = rateCode(i);
      const perBase = code === null ? undefined : day.rates.get(code);
      // the source quotes units of the instrument per one base unit; the table keeps the price of one unit
      if (perBase !== undefined && perBase > 0 && Number.isFinite(perBase))
        prices.set(i.id, 1 / perBase);
    }
    historical.set(day.date, prices);
  }
  return {
    base,
    dates: [...historical.keys()].sort(),
    historical,
    current,
    maxAgeDays,
  };
}

/**
 * The rate of `instrument` for `date`: the nearest historical rate on or before it within `maxAgeDays`, else
 * ZenMoney's current rate (marked `current`). Throws UnknownInstrumentError when there is neither.
 */
export function quoteAt(table: RateTable, instrument: InstrumentId, date: string): RateQuote {
  if (instrument === table.base) return { rate: 1, rateDate: null, source: "same" };
  const oldest = shiftDate(date, -table.maxAgeDays);
  // last index with dates[i] <= date
  let low = 0;
  let high = table.dates.length - 1;
  let index = -1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if ((table.dates[mid] ?? "") <= date) {
      index = mid;
      low = mid + 1;
    } else high = mid - 1;
  }
  for (let i = index; i >= 0; i--) {
    const day = table.dates[i] ?? "";
    if (day < oldest) break;
    const rate = table.historical.get(day)?.get(instrument);
    if (rate !== undefined) return { rate, rateDate: day, source: "historical" };
  }
  const fallback = table.current.get(instrument);
  if (!fallback) throw new UnknownInstrumentError(instrument);
  return { rate: fallback.rate, rateDate: fallback.date, source: "current" };
}

/** An amount in the display currency with the rate that made it. */
export interface Valued {
  readonly money: Money;
  /** The native amount it came from. */
  readonly source: Money;
  /** Display units per native unit. */
  readonly rate: number;
  readonly rateDate: string | null;
  readonly rateSource: RateSource;
}

/** `value` in the table's base at the rate for `date`. */
export function convertAt(value: Money, date: string, table: RateTable): Valued {
  const quote = quoteAt(table, value.instrument, date);
  return {
    money: convertAtRate(value, table.base, quote.rate),
    source: value,
    rate: quote.rate,
    rateDate: quote.rateDate,
    rateSource: quote.source,
  };
}

/**
 * One leg of a transfer in the table's base, signed as `leg` is. When the other leg is already in the base, that leg
 * is the value: the rate the transfer implies is what the user actually got. Otherwise the market rate of `date`.
 */
export function convertLeg(leg: Money, counter: Money, date: string, table: RateTable): Valued {
  if (leg.instrument === table.base || counter.instrument !== table.base || leg.units === 0)
    return convertAt(leg, date, table);
  return {
    money: { units: Math.sign(leg.units) * Math.abs(counter.units), instrument: table.base },
    source: leg,
    rate: Math.abs(counter.units / leg.units),
    rateDate: date,
    rateSource: "transfer",
  };
}

/** What a converted total needs to say about its rates in a tooltip. */
export interface RateNote {
  /** The oldest rate date used; null when nothing was converted. */
  readonly rateDate: string | null;
  /** Some part used ZenMoney's current rate because no historical one was available. */
  readonly currentRate: boolean;
}

export const NO_RATES: RateNote = { rateDate: null, currentRate: false };

/** The combined note of several conversions. */
export function noteOf(
  items: Iterable<Pick<Valued, "rateDate" | "rateSource"> | RateNote>,
): RateNote {
  let rateDate: string | null = null;
  let currentRate = false;
  for (const item of items) {
    if (item.rateDate !== null && (rateDate === null || item.rateDate < rateDate))
      rateDate = item.rateDate;
    if ("rateSource" in item ? item.rateSource === "current" : item.currentRate) currentRate = true;
  }
  return { rateDate, currentRate };
}

// ---- calendar days ----

const DAY_MS = 86_400_000;

/** Days since 1970-01-01 of a 'YYYY-MM-DD' date; calendar arithmetic, no time zone. */
export function dayNumber(date: string): number {
  const [y = 1970, m = 1, d = 1] = date.split("-").map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / DAY_MS);
}

export function dateOfDay(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

/** The date `days` later (earlier when negative). */
export const shiftDate = (date: string, days: number): string => dateOfDay(dayNumber(date) + days);

/** Every date from `first` to `last`, both inclusive. */
export function eachDay(first: string, last: string): string[] {
  const out: string[] = [];
  for (let d = dayNumber(first), end = dayNumber(last); d <= end; d++) out.push(dateOfDay(d));
  return out;
}

// ---- sampling ----

/** A chart over a period gets at most about this many rate sets. */
export const MAX_SAMPLES = 60;

/** Days between two samples of a period: 1 up to 60 days, 2 for a quarter, 7 for a year, ~monthly beyond 5 years. */
export const sampleStep = (first: string, last: string): number =>
  Math.max(1, Math.ceil((dayNumber(last) - dayNumber(first) + 1) / MAX_SAMPLES));

/** How old a sampled rate may be for a date between samples: one step, plus the source's publishing lag. */
export const maxRateAge = (step: number): number => step + 7;

/**
 * The dates a period is sampled on, for its chart points and its rate requests: both ends, plus every date whose day
 * number is a multiple of the step. Anchoring on the day number (not on the period's start) keeps the same dates from
 * one day to the next, so the cached rate sets are reused as the period moves. At most MAX_SAMPLES + 2 dates: daily up
 * to 60 days, every other day for 3 months, weekly (53 + 2) for a year.
 */
export function sampleDates(first: string, last: string): string[] {
  if (last < first) return [];
  const step = sampleStep(first, last);
  const start = dayNumber(first);
  const end = dayNumber(last);
  const days = new Set<number>([start, end]);
  for (let d = Math.ceil(start / step) * step; d <= end; d += step) days.add(d);
  return [...days].sort((a, b) => a - b).map(dateOfDay);
}

/**
 * The source publishes a day's set one or two days later; until then the date answers 404 (and the
 * fallback host fails the browser's CORS check), so the newest days are not asked for. A date
 * after the last published one takes the nearest earlier sample, which names its own date.
 */
export const PUBLISH_LAG_DAYS = 2;

/** The sampled dates worth requesting: inside the source's coverage and already published. */
export const requestableDates = (dates: Iterable<string>, today: string): string[] => {
  const newest = shiftDate(today, -PUBLISH_LAG_DAYS);
  return [...new Set(dates)].filter((d) => d >= RATES_COVERAGE_START && d <= newest).sort();
};
