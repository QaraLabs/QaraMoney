import { getRouteApi } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { useMemo } from "react";

import { BreakdownBlock } from "#/components/breakdown/breakdown-block.tsx";
import { Amount } from "#/components/money/amount.tsx";
import { DeltaPill } from "#/components/money/delta-pill.tsx";
import { ValuedAmount } from "#/components/money/valued-amount.tsx";
import { CardAction, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import { useAnalyticsData } from "#/hooks/use-analytics-data.ts";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { monthBreakdown, monthStrip } from "#/lib/breakdown.ts";
import { formatMonth, formatMonthInText } from "#/lib/format-date.ts";
import { formatChange } from "#/lib/format-percent.ts";
import { localeAtom } from "#/lib/locale.ts";
import { currentMonth, isoDate, monthRange, shiftMonth, type Month } from "#/lib/month.ts";
import type { Instrument } from "#/shared/api/zenmoney/instruments.ts";
import { m } from "#/shared/i18n/messages.js";

import { stripEnd } from "../-lib/view.ts";
import { BreakdownLayout, BreakdownSkeleton } from "./breakdown-layout.tsx";
import { CategoryTrend } from "#/components/breakdown/category-trend.tsx";
import { Largest } from "./largest.tsx";
import { MonthChanges } from "./month-changes.tsx";
import { MonthStrip } from "./month-strip.tsx";
import { ViewMenu } from "./view-menu.tsx";

const route = getRouteApi("/(app)/analytics/");

export function BreakdownContent({ ledger, base }: { ledger: Ledger; base: Instrument }) {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const locale = useSelector(localeAtom);
  const now = currentMonth(ledger.user.monthStartDay);
  const month = search.month ?? now;
  const kind = search.kind ?? "expense";
  const optional = kind === "expense" && search.optional === true;
  const by = search.by ?? "category";
  const chart = search.chart ?? "donut";
  const last = stripEnd(month, now);
  const first = shiftMonth(last, -11);
  const today = isoDate(new Date());
  const { transactions, ctx } = useAnalyticsData(ledger, base, shiftMonth(first, -1), last, today);

  const set = (patch: Partial<typeof search>) =>
    void navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true });
  const show = (next: Month) =>
    void navigate({ search: (prev) => ({ ...prev, month: next === now ? undefined : next }) });

  const data = useMemo(() => {
    if (!transactions) return null;
    return {
      breakdown: monthBreakdown(transactions, month, kind, by, ctx, {
        largestLimit: 20,
        optional,
      }),
      strip: monthStrip(transactions, last, kind, ctx, { optional }),
      months: Array.from({ length: 12 }, (_, i) =>
        monthBreakdown(transactions, shiftMonth(first, i), kind, by, ctx, { optional }),
      ),
    };
  }, [transactions, month, kind, by, ctx, last, first, optional]);

  if (!data) return <BreakdownSkeleton />;

  const { breakdown: b } = data;
  const currency = ledger.currencyOf(b.total.instrument);
  const tone = kind === "income" ? "income" : "plain";
  const previousName = formatMonthInText(shiftMonth(month, -1), locale);
  const title =
    kind === "income"
      ? m.overview_income()
      : optional
        ? m.analytics_optional_expenses()
        : m.overview_expenses();
  const byId = new Map((transactions ?? []).map((t) => [t.id, t]));
  const range = monthRange(month, ledger.user.monthStartDay);
  // more spending is not good news; more income is
  const better = (delta: number) => (kind === "income" ? delta > 0 : delta < 0);

  return (
    <BreakdownLayout
      summary={
        <CardContent className="grid items-center gap-x-8 gap-y-4 @3xl:grid-cols-[minmax(14rem,auto)_minmax(0,1fr)]">
          <div className="flex min-w-0 flex-col gap-2">
            <div className="type-body text-muted-foreground">{title}</div>
            <div className="flex flex-wrap items-center gap-3">
              <ValuedAmount
                value={b.total}
                rates={b.rates}
                currency={currency}
                tone={tone}
                size="headline"
              />
              {b.change !== null && (
                <DeltaPill tone={better(b.change) ? "income" : "neutral"}>
                  {formatChange(b.change, locale)}
                </DeltaPill>
              )}
            </div>
            <div className="type-label font-normal text-muted-foreground">
              <Amount value={b.previous} currency={currency} tone="muted" size="label" />{" "}
              {m.analytics_in_month({ month: previousName })}
            </div>
          </div>
          <MonthStrip
            strip={data.strip}
            selected={month}
            tone={tone}
            currency={currency}
            onPick={show}
          />
        </CardContent>
      }
      chart={
        <>
          <CardHeader className="items-center">
            <CardTitle className="min-w-0 truncate">
              {by === "category"
                ? m.analytics_by_category_title({ kind: title })
                : m.analytics_by_payee_title({ kind: title })}
            </CardTitle>
            {/* it changes only this card, so it lives here, the same in every chart type */}
            <CardAction className="self-center">
              <ViewMenu
                chart={chart}
                by={by}
                onChartChange={(next) => set({ chart: next === "donut" ? undefined : next })}
                onGroupingChange={(next) => set({ by: next === "category" ? undefined : next })}
              />
            </CardAction>
          </CardHeader>
          <CardContent>
            <BreakdownBlock
              breakdown={b}
              ledger={ledger}
              title={title}
              detail={formatMonth(month, locale)}
              chart={chart === "trend" ? "donut" : chart}
              // as tall as the trend, tiles and bubbles (300px), so switching the chart type moves
              // nothing
              donutSize={300}
              showChange
              steady
              replacement={
                chart === "trend" ? (
                  <CategoryTrend months={data.months} selected={month} ledger={ledger} />
                ) : undefined
              }
            />
          </CardContent>
        </>
      }
      changes={<MonthChanges months={data.months} selected={month} breakdown={b} ledger={ledger} />}
      largest={
        <Largest
          largest={b.largest}
          transactionsById={byId}
          count={b.groups.reduce((n, g) => n + g.transactionIds.length, 0)}
          monthCount={
            (transactions ?? []).filter((t) => t.date >= range.from && t.date < range.to).length
          }
          month={month}
          ledger={ledger}
        />
      }
    />
  );
}
