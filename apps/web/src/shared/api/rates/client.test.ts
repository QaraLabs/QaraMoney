import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vite-plus/test";

import { quoteAt } from "#/lib/rates.ts";
import type { Instrument } from "#/shared/api/zenmoney/instruments.ts";

import { fetchRatesDay, RatesUnavailableError } from "./client";
import { combineRateDays, ratesDayQuery, ratesKeys } from "./queries";

const body = (date: string, rates: Record<string, unknown>) => ({ date, kzt: rates });

/** A fetch that answers by host and records what it was asked. */
function fakeFetch(answers: { cdn?: unknown; pages?: unknown }) {
  const calls: string[] = [];
  const respond = (answer: unknown): Response => {
    if (answer === 404) return new Response("Not found", { status: 404 });
    if (answer === 500) return new Response("Oops", { status: 500 });
    return Response.json(answer);
  };
  const impl: typeof fetch = async (input) => {
    const url = input instanceof Request ? input.url : input.toString();
    calls.push(url);
    const answer = url.includes("jsdelivr") ? answers.cdn : answers.pages;
    if (answer === "offline") throw new TypeError("Failed to fetch");
    return respond(answer);
  };
  return { impl, calls };
}

describe("fetchRatesDay", () => {
  it("reads the CDN's set, names its date, and asks for nothing but a date and a base", async () => {
    const { impl, calls } = fakeFetch({
      cdn: body("2026-01-05", { usd: 0.002, usdt: 0.00201, bad: "x", zero: 0 }),
    });
    const day = await fetchRatesDay("2026-01-05", "kzt", { fetch: impl });
    expect(day.date).toBe("2026-01-05");
    expect([...day.rates]).toEqual([
      ["usd", 0.002],
      ["usdt", 0.00201],
    ]);
    expect(calls).toEqual([
      "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@2026-01-05/v1/currencies/kzt.min.json",
    ]);
  });

  it("falls back to the second host when the CDN fails or lacks the file", async () => {
    for (const cdn of ["offline", 500, 404]) {
      const { impl, calls } = fakeFetch({ cdn, pages: body("2026-01-05", { usd: 0.002 }) });
      const day = await fetchRatesDay("2026-01-05", "kzt", { fetch: impl });
      expect(day.rates.get("usd")).toBe(0.002);
      expect(calls[1]).toBe("https://2026-01-05.currency-api.pages.dev/v1/currencies/kzt.min.json");
    }
  });

  it("reports a date neither host publishes as unavailable, and a network failure as itself", async () => {
    await expect(
      fetchRatesDay("2024-03-01", "kzt", { fetch: fakeFetch({ cdn: 404, pages: 404 }).impl }),
    ).rejects.toBeInstanceOf(RatesUnavailableError);
    await expect(
      fetchRatesDay("2026-01-05", "kzt", {
        fetch: fakeFetch({ cdn: "offline", pages: "offline" }).impl,
      }),
    ).rejects.toBeInstanceOf(TypeError);
  });

  it("rejects a body that is not a rate set", async () => {
    await expect(
      fetchRatesDay("2026-01-05", "kzt", { fetch: fakeFetch({ cdn: { date: "soon" } }).impl }),
    ).rejects.toThrow();
    await expect(
      fetchRatesDay("2026-01-05", "kzt", {
        fetch: fakeFetch({ cdn: { date: "2026-01-05", usd: {} } }).impl,
      }),
    ).rejects.toThrow();
  });
});

const instrument = (id: number, shortTitle: string, rate: number): Instrument => ({
  id,
  shortTitle,
  rate,
  title: shortTitle,
  symbol: shortTitle,
  changed: Date.UTC(2026, 11, 1, 12) / 1000,
});
const KZT = instrument(10543, "KZT", 0.16);
const USD = instrument(1, "USD", 84);
const instruments = new Map([
  [KZT.id, KZT],
  [USD.id, USD],
]);

describe("rates queries", () => {
  it("caches one day per base and date for good", async () => {
    const client = new QueryClient();
    const { impl, calls } = fakeFetch({ cdn: body("2026-01-05", { usd: 0.002 }) });
    const options = ratesDayQuery("kzt", "2026-01-05", impl);
    expect(options.queryKey).toEqual(ratesKeys.day("kzt", "2026-01-05"));
    await client.fetchQuery(options);
    await client.fetchQuery(options);
    expect(calls).toHaveLength(1);
  });

  it("builds a table from what arrived and lists what did not, which then converts at the current rate", () => {
    const result = combineRateDays(
      KZT,
      instruments,
      ["2026-01-05", "2026-01-12", "2026-01-19"],
      [
        { data: { date: "2026-01-05", rates: new Map([["usd", 0.002]]) }, isPending: false },
        { data: undefined, isPending: false },
        { data: undefined, isPending: true },
      ],
      7,
    );
    expect(result.pending).toBe(true);
    expect(result.missing).toEqual(["2026-01-12"]);
    expect(quoteAt(result.table, USD.id, "2026-01-12")).toMatchObject({
      rate: 500,
      source: "historical",
    });
    // beyond one step plus the publishing lag the old set is not used
    expect(quoteAt(result.table, USD.id, "2026-01-20")).toMatchObject({
      rate: 525,
      source: "current",
    });
  });
});
