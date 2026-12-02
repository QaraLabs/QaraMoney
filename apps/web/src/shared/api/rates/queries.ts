// Historical rates as TanStack Query state: one query per (base, date), fetched once and kept for the session, since a
// past day's rate set never changes. A screen asks for its sampled dates (`sampleDates` in `#/lib/rates`) and gets one
// `RateTable`; whatever could not be fetched falls back to ZenMoney's current rate inside the table, marked as such.
import { queryOptions, useQueries, type UseQueryResult } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";

import {
  buildRateTable,
  maxRateAge,
  rateCode,
  requestableDates,
  type RatesDay,
  type RateTable,
} from "#/lib/rates.ts";
import type { Instrument } from "#/shared/api/zenmoney/instruments.ts";

import { fetchRatesDay, RatesUnavailableError } from "./client.ts";

export const ratesKeys = {
  all: ["rates"] as const,
  day: (base: string, date: string) => ["rates", base, date] as const,
};

export const ratesDayQuery = (base: string, date: string, fetchImpl?: typeof fetch) =>
  queryOptions({
    queryKey: ratesKeys.day(base, date),
    queryFn: ({ signal }) => fetchRatesDay(date, base, { fetch: fetchImpl, signal }),
    staleTime: Infinity,
    gcTime: Infinity,
    // a date that is not published is not going to be on a retry; a network error gets one more try
    retry: (failures, error) => !(error instanceof RatesUnavailableError) && failures < 1,
  });

export interface RateTableResult {
  /** Always usable: dates without a fetched set fall back to current rates, marked per conversion. */
  readonly table: RateTable;
  /** Some requested dates are still loading. */
  readonly pending: boolean;
  /** Requested dates with no rate set (offline, not published, failed). */
  readonly missing: readonly string[];
}

/** The pure part of `useRateTable`, tested without React. */
export function combineRateDays(
  base: Instrument,
  instruments: ReadonlyMap<number, Instrument>,
  dates: readonly string[],
  results: readonly Pick<UseQueryResult<RatesDay>, "data" | "isPending">[],
  step: number,
): RateTableResult {
  const days: RatesDay[] = [];
  const missing: string[] = [];
  results.forEach((result, i) => {
    if (result.data) days.push(result.data);
    else if (!result.isPending) missing.push(dates[i] ?? "");
  });
  return {
    table: buildRateTable({
      base: base.id,
      instruments: instruments.values(),
      days,
      maxAgeDays: maxRateAge(step),
    }),
    pending: results.some((r) => r.isPending),
    missing,
  };
}

/**
 * Rates in `base` (the display currency) for the sampled `dates` of one screen. `step` is the sampling step those
 * dates were made with (`sampleStep`); it bounds how far back a date between samples may look for a rate. Dates
 * before the source's coverage or not published yet (`requestableDates`) are not requested.
 */
export function useRateTable({
  base,
  instruments,
  dates,
  step,
  today,
}: {
  readonly base: Instrument;
  readonly instruments: ReadonlyMap<number, Instrument>;
  readonly dates: readonly string[];
  readonly step: number;
  readonly today: string;
}): RateTableResult {
  const code = rateCode(base);
  // a base the source cannot have is never requested: everything converts at current rates, marked
  const key = code === null ? "" : requestableDates(dates, today).join(",");
  // by content, so a caller that rebuilds an equal date list each render keeps the same table
  const requested = useMemo(() => (key === "" ? [] : key.split(",")), [key]);
  const combine = useCallback(
    (results: UseQueryResult<RatesDay>[]) =>
      combineRateDays(base, instruments, requested, results, step),
    [base, instruments, requested, step],
  );
  return useQueries({
    queries: requested.map((date) => ratesDayQuery(code ?? "", date)),
    combine,
  });
}
