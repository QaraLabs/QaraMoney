import { useMemo } from "react";

import { useAnalyticsData } from "#/hooks/use-analytics-data.ts";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { monthBreakdown } from "#/lib/breakdown.ts";
import { currentMonth, isoDate, monthRange } from "#/lib/month.ts";
import { periodEnd } from "#/lib/period-end.ts";
import type { Instrument } from "#/shared/api/zenmoney/instruments.ts";
import { useReminderMarkers } from "#/shared/api/zenmoney/reminders.ts";

// The figures of the period end (DESIGN.md, Plans and Overview) for the period running now, cut by
// the user's month start day: what it spent so far, counted as the Overview's Expenses (refunds netted,
// each at its own day's rate), and what is free at its end. Null until the data is there. It reads
// every account and plan, whatever account a screen is filtered by: it is about the whole balance.
export function usePeriodEnd(ledger: Ledger, base: Instrument) {
  const startDay = ledger.user.monthStartDay;
  const month = currentMonth(startDay);
  const today = isoDate(new Date());
  const period = useMemo(() => monthRange(month, startDay), [month, startDay]);
  const markers = useReminderMarkers(period).data;
  const { transactions, ctx } = useAnalyticsData(ledger, base, month, month, today);
  return useMemo(() => {
    if (!markers || !transactions) return null;
    return {
      period,
      spent: monthBreakdown(transactions, month, "expense", "category", ctx),
      end: periodEnd(ledger.accounts, markers, period, ledger.currency, ledger.instruments),
    };
  }, [markers, transactions, month, period, ctx, ledger]);
}
