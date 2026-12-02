// Daily exchange rates from the free fawazahmed0 currency API (github.com/fawazahmed0/exchange-api): one static JSON
// file per date and base currency, published on jsDelivr's npm CDN with Cloudflare Pages as the fallback host.
//
// Privacy: a request names only a calendar date and the display currency's code. It carries no amount, account,
// token or identifier, so it reveals nothing of the user's finances; the rate sets are public static files.
//
// Facts checked on 2026-12-03:
// - URL: `.../currency-api@{YYYY-MM-DD}/v1/currencies/{base}.min.json`, codes in lowercase.
// - Body: `{ "date": "YYYY-MM-DD", "{base}": { "{code}": units of code per one base unit, ... } }`.
// - Coverage starts 2024-03-02 (2024-03-01 and earlier answer 404). The newest set lags one or two days behind today;
//   a date that is not published yet also answers 404.
// - About 340 codes, crypto included (`usdt`, `usdc`, `btc`). The list changes over time (2024 sets had ~700), so a
//   code can be missing on some dates.
import { z } from "zod";

import type { RatesDay } from "#/lib/rates.ts";

export const rateUrls = (date: string, base: string): readonly string[] => [
  `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@${date}/v1/currencies/${base}.min.json`,
  `https://${date}.currency-api.pages.dev/v1/currencies/${base}.min.json`,
];

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const bodySchema = z.looseObject({ date: isoDate });
/** Non-numeric or non-positive entries are dropped, not fatal: one bad code must not lose the whole day. */
const ratesSchema = z.record(z.string(), z.unknown());

/** The source has no rate set for this date and base (not published yet, before coverage, or an unknown base). */
export class RatesUnavailableError extends Error {
  constructor(date: string, base: string) {
    super(`No exchange rates for ${base} on ${date}`);
    this.name = "RatesUnavailableError";
  }
}

async function fetchJson(url: string, fetchImpl: typeof fetch, signal?: AbortSignal) {
  const response = await fetchImpl(url, { signal });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Exchange rates: HTTP ${response.status}`);
  return (await response.json()) as unknown;
}

/** One day's rate set for `base` (lowercase code), from the CDN, else from the fallback host. */
export async function fetchRatesDay(
  date: string,
  base: string,
  { fetch: fetchImpl = fetch, signal }: { fetch?: typeof fetch; signal?: AbortSignal } = {},
): Promise<RatesDay> {
  let lastError: unknown = null;
  for (const url of rateUrls(date, base)) {
    let body: unknown;
    try {
      body = await fetchJson(url, fetchImpl, signal);
    } catch (error) {
      if (signal?.aborted) throw error;
      lastError = error;
      continue;
    }
    if (body === null) continue;
    const parsed = bodySchema.parse(body);
    const rates = new Map<string, number>();
    for (const [code, value] of Object.entries(ratesSchema.parse(parsed[base]))) {
      if (typeof value === "number" && Number.isFinite(value) && value > 0) rates.set(code, value);
    }
    // the file's own date, which names the rate
    return { date: parsed.date, rates };
  }
  throw lastError ?? new RatesUnavailableError(date, base);
}
