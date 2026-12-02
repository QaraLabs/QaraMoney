import { useMemo } from "react";

import type { Ledger } from "#/hooks/use-ledger.ts";
import type { AnalyticsContext } from "#/lib/breakdown.ts";
import type { Month } from "#/lib/month.ts";
import { useRateTable } from "#/shared/api/rates/queries.ts";
import type { Instrument } from "#/shared/api/zenmoney/instruments.ts";
import { useTransactions } from "#/shared/api/zenmoney/transactions.ts";

import { analyticsSampling } from "../-lib/trends.ts";

// What both tabs read: every transaction, and rates in the main currency for the months on show,
// sampled as `analyticsSampling` says. The context is rebuilt when a rate set arrives, so figures
// move from today's rate to the day's rate as the sets load.
export function useAnalyticsData(
  ledger: Ledger,
  base: Instrument,
  first: Month,
  last: Month,
  today: string,
) {
  const transactions = useTransactions().data;
  const sampling = useMemo(() => analyticsSampling(first, last, today), [first, last, today]);
  const rates = useRateTable({
    base,
    instruments: ledger.instruments,
    dates: sampling.dates,
    step: sampling.step,
    today,
  });
  const ctx = useMemo(
    (): AnalyticsContext => ({
      accountsById: ledger.accountsById,
      tagsById: ledger.tagsById,
      merchantsById: ledger.merchantsById,
      rates: rates.table,
    }),
    [ledger, rates.table],
  );
  return { transactions, ctx, pending: rates.pending, missing: rates.missing };
}
