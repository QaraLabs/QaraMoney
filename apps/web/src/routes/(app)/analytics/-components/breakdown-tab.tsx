import { useHotkey } from "@tanstack/react-hotkeys";
import { getRouteApi, Link } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { useMemo } from "react";

import { BreakdownBlock } from "#/components/breakdown/breakdown-block.tsx";
import { Amount } from "#/components/money/amount.tsx";
import { DeltaPill } from "#/components/money/delta-pill.tsx";
import { ValuedAmount } from "#/components/money/valued-amount.tsx";
import { MonthPicker } from "#/components/month-picker.tsx";
import { PageToolbar } from "#/components/page.tsx";
import { ScrollRow } from "#/components/scroll-row.tsx";
import { SegmentedControl } from "#/components/segmented-control.tsx";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import { Separator } from "#/components/ui/separator.tsx";
import { ToggleGroupItem } from "#/components/ui/toggle-group.tsx";
import { TransactionRow } from "#/features/transaction-row/index.ts";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { monthBreakdown, monthStrip, type BreakdownGroup } from "#/lib/breakdown.ts";
import { formatMonth, formatMonthInText } from "#/lib/format-date.ts";
import { formatChange } from "#/lib/format-percent.ts";
import { localeAtom } from "#/lib/locale.ts";
import { currentMonth, isoDate, shiftMonth, type Month } from "#/lib/month.ts";
import { shortcuts } from "#/lib/shortcuts.ts";
import type { Instrument } from "#/shared/api/zenmoney/instruments.ts";
import { m } from "#/shared/i18n/messages.js";

import { AnalyticsSkeleton, BREAKDOWN_CHARTS } from "./analytics-page.tsx";
import { CategoryTrend } from "./category-trend.tsx";
import { MonthStrip } from "./month-strip.tsx";
import { useAnalyticsData } from "./use-analytics.ts";

const route = getRouteApi("/(app)/analytics/");

/** The strip shows twelve months with the chosen one in it: up to six after it, never the future. */
function stripEnd(month: Month, now: Month): Month {
  const later = shiftMonth(month, 6);
  return later < now ? later : month > now ? month : now;
}

export function BreakdownTab({ ledger, base }: { ledger: Ledger; base: Instrument }) {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const locale = useSelector(localeAtom);
  const now = currentMonth();
  const month = search.month ?? now;
  const kind = search.kind ?? "expense";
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
  useHotkey(shortcuts.previousMonth, () => show(shiftMonth(month, -1)));
  useHotkey(shortcuts.nextMonth, () => show(shiftMonth(month, 1)));

  const data = useMemo(() => {
    if (!transactions) return null;
    return {
      breakdown: monthBreakdown(transactions, month, kind, by, ctx, { largestLimit: 6 }),
      strip: monthStrip(transactions, last, kind, ctx),
      months: Array.from({ length: 12 }, (_, i) =>
        monthBreakdown(transactions, shiftMonth(first, i), kind, by, ctx),
      ),
    };
  }, [transactions, month, kind, by, ctx, last, first]);

  // What to break down and how to draw it, then the month. On a phone the three switches share
  // one row that scrolls sideways and the month picker takes the row under it, full width.
  const controls = (
    <PageToolbar className="max-sm:flex-col max-sm:flex-nowrap max-sm:items-stretch">
      {/* from `sm` the switches are the toolbar's own items, so the month wraps only when they do */}
      <ScrollRow className="sm:contents">
        <SegmentedControl
          aria-label={m.analytics_kind()}
          values={["expense", "income"] as const}
          value={kind}
          onValueChange={(next) => set({ kind: next === "expense" ? undefined : next })}
        >
          <ToggleGroupItem value="expense">{m.overview_expenses()}</ToggleGroupItem>
          <ToggleGroupItem value="income">{m.overview_income()}</ToggleGroupItem>
        </SegmentedControl>
        <SegmentedControl
          aria-label={m.analytics_by()}
          values={["category", "payee"] as const}
          value={by}
          onValueChange={(next) => set({ by: next === "category" ? undefined : next })}
        >
          <ToggleGroupItem value="category">{m.analytics_by_category()}</ToggleGroupItem>
          <ToggleGroupItem value="payee">{m.analytics_by_payee()}</ToggleGroupItem>
        </SegmentedControl>
        <SegmentedControl
          aria-label={m.analytics_chart()}
          values={BREAKDOWN_CHARTS}
          value={chart}
          onValueChange={(next) => set({ chart: next === "donut" ? undefined : next })}
        >
          <ToggleGroupItem value="donut">{m.analytics_chart_donut()}</ToggleGroupItem>
          <ToggleGroupItem value="trend">{m.analytics_chart_trend()}</ToggleGroupItem>
          <ToggleGroupItem value="tiles">{m.analytics_chart_tiles()}</ToggleGroupItem>
          <ToggleGroupItem value="bubbles">{m.analytics_chart_bubbles()}</ToggleGroupItem>
        </SegmentedControl>
      </ScrollRow>
      <MonthPicker month={month} onMonthChange={show} className="sm:ml-auto" />
    </PageToolbar>
  );

  if (!data)
    return (
      <>
        {controls}
        <AnalyticsSkeleton />
      </>
    );

  const { breakdown: b } = data;
  const currency = ledger.currencyOf(b.total.instrument);
  const tone = kind === "income" ? "income" : "plain";
  const previousName = formatMonthInText(shiftMonth(month, -1), locale);
  const title = kind === "income" ? m.overview_income() : m.overview_expenses();
  const nameOf = (g: BreakdownGroup) =>
    by === "category" ? (g.tag?.title ?? m.tx_no_category()) : (g.payee ?? m.breakdown_no_payee());
  const byId = new Map((transactions ?? []).map((t) => [t.id, t]));
  // more spending is not good news; more income is
  const better = (delta: number) => (kind === "income" ? delta > 0 : delta < 0);

  return (
    <>
      {controls}
      <div className="grid items-start gap-3 max-sm:gap-2 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex min-w-0 flex-col gap-3 max-sm:gap-2">
          <Card>
            <CardContent className="flex flex-col gap-6">
              <BreakdownBlock
                breakdown={b}
                ledger={ledger}
                title={title}
                detail={formatMonth(month, locale)}
                chart={chart === "trend" ? "donut" : chart}
                // as tall as the trend, tiles and bubbles (300px), so switching the chart type
                // leaves the card's height, and the cards under it, where they were
                donutSize={300}
                showChange
                replacement={
                  chart === "trend" ? (
                    <CategoryTrend months={data.months} selected={month} ledger={ledger} />
                  ) : undefined
                }
              />
              <Separator />
              <MonthStrip
                strip={data.strip}
                selected={month}
                tone={tone}
                currency={currency}
                onPick={show}
              />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>{m.analytics_largest()}</CardTitle>
              <CardAction className="type-label font-normal text-muted-foreground">
                {m.savings_transactions_count({
                  count: b.groups.reduce((n, g) => n + g.transactionIds.length, 0),
                })}
              </CardAction>
            </CardHeader>
            <CardContent className="flex flex-col px-3">
              {b.largest.length === 0 ? (
                <p className="px-3 py-2 text-muted-foreground">{m.overview_nothing()}</p>
              ) : (
                b.largest.map((l) => {
                  const t = byId.get(l.id);
                  return (
                    t && (
                      <TransactionRow
                        key={l.id}
                        transaction={t}
                        ledger={ledger}
                        render={<Link to="/transactions" search={{ month, open: l.id }} />}
                      />
                    )
                  );
                })
              )}
            </CardContent>
          </Card>
        </div>

        {/* the total and what moved it lead on a narrow screen, where the columns stack */}
        <div className="flex min-w-0 flex-col gap-3 max-xl:order-first max-sm:gap-2">
          <Card>
            <CardContent className="flex flex-col gap-2">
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
            </CardContent>
          </Card>
          <Card>
            <CardContent className="grid grid-cols-2 gap-6">
              {(
                [
                  [m.analytics_grew(), b.grew],
                  [m.analytics_fell(), b.fell],
                ] as const
              ).map(([heading, groups]) => (
                <div key={heading} className="flex min-w-0 flex-col gap-3">
                  <div className="type-label font-normal text-muted-foreground">{heading}</div>
                  {groups.length === 0 ? (
                    <div className="type-label font-normal text-faint">—</div>
                  ) : (
                    groups.map((g) => (
                      <div key={g.key} className="flex min-w-0 flex-col">
                        <span className="truncate type-body">{nameOf(g)}</span>
                        <Amount
                          value={g.delta}
                          currency={currency}
                          tone="muted"
                          size="label"
                          signed
                        />
                      </div>
                    ))
                  )}
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
