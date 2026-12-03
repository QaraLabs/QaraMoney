import { useHotkey } from "@tanstack/react-hotkeys";
import { getRouteApi, Link } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { PlusIcon, TrayIcon, WarningIcon, XIcon } from "@phosphor-icons/react";
import { useCallback, useMemo } from "react";

import { BreakdownBlock } from "#/components/breakdown/breakdown-block.tsx";
import { ChartSwatch } from "#/components/charts/chart-swatch.tsx";
import { ConvertedAmount } from "#/components/money/converted-amount.tsx";
import { MonthPicker } from "#/components/month-picker.tsx";
import { Page, PageHeader, PageHeaderControls, PageHeaderTitle } from "#/components/page.tsx";
import { Stat, StatDetail, StatGroup, StatLabel, StatValue } from "#/components/stat.tsx";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "#/components/ui/empty.tsx";
import { Skeleton } from "#/components/ui/skeleton.tsx";
import { syncErrorMessage } from "#/features/sync-status/index.ts";
import { useLedger, type Ledger } from "#/hooks/use-ledger.ts";
import { monthBreakdown, type AnalyticsContext } from "#/lib/breakdown.ts";
import {
  formatComparedMonth,
  formatDay,
  formatMonth,
  formatMonthInText,
} from "#/lib/format-date.ts";
import { formatChange, formatPercent } from "#/lib/format-percent.ts";
import { movementTone } from "#/lib/ledger.ts";
import { localeAtom } from "#/lib/locale.ts";
import { currentMonth, isoDate, monthRange, shiftMonth, type Month } from "#/lib/month.ts";
import { buildRateTable, shiftDate } from "#/lib/rates.ts";
import { shortcuts } from "#/lib/shortcuts.ts";
import { useReminderMarkers } from "#/shared/api/zenmoney/reminders.ts";
import { useSyncNow } from "#/shared/api/zenmoney/sync.ts";
import { useTransactions } from "#/shared/api/zenmoney/transactions.ts";
import { m } from "#/shared/i18n/messages.js";

import { monthSummary, type Stat as StatData } from "../-lib/month-summary.ts";
import { plannedByDay, spendingByDay } from "../-lib/spending.ts";
import { OverviewTransactions } from "./overview-transactions.tsx";
import { SpendingChart } from "./spending-chart.tsx";

const route = getRouteApi("/(app)/overview/");

export function OverviewPage() {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const month = search.month ?? currentMonth();
  const state = useLedger();
  const syncNow = useSyncNow();

  const show = (next: Month) =>
    void navigate({ search: (prev) => ({ ...prev, month: next, day: undefined }) });
  const go = (count: number) => show(shiftMonth(month, count));
  useHotkey(shortcuts.previousMonth, () => go(-1));
  useHotkey(shortcuts.nextMonth, () => go(1));

  return (
    <Page>
      <PageHeader>
        <PageHeaderTitle>{m.nav_overview()}</PageHeaderTitle>
        <PageHeaderControls>
          <MonthPicker month={month} onMonthChange={show} className="max-sm:w-full" />
        </PageHeaderControls>
      </PageHeader>
      {state.status === "ready" ? (
        <Month ledger={state.ledger} month={month} />
      ) : state.status === "error" ? (
        <Card>
          <CardContent>
            <Alert variant="destructive">
              <WarningIcon />
              <AlertTitle>{m.region_error_title()}</AlertTitle>
              <AlertDescription>{syncErrorMessage(state.error.code)}</AlertDescription>
              <AlertAction>
                <Button variant="secondary" size="sm" onClick={() => syncNow.mutate()}>
                  {m.sync_retry()}
                </Button>
              </AlertAction>
            </Alert>
          </CardContent>
        </Card>
      ) : (
        <OverviewSkeleton />
      )}
    </Page>
  );
}

function Month({ ledger, month }: { ledger: Ledger; month: Month }) {
  const { account, day } = route.useSearch();
  const navigate = route.useNavigate();
  const pickDay = useCallback(
    (date: string | undefined) => void navigate({ search: (prev) => ({ ...prev, day: date }) }),
    [navigate],
  );
  const locale = useSelector(localeAtom);
  const current = useTransactions({ account, ...monthRange(month) }).data;
  const previous = useTransactions({ account, ...monthRange(shiftMonth(month, -1)) }).data;
  const markers = useReminderMarkers(monthRange(month)).data;
  const context = useMemo(
    () => ({
      currency: ledger.currency,
      rates: ledger.instruments,
      accountsById: ledger.accountsById,
    }),
    [ledger],
  );
  const summary = useMemo(
    () => (current && previous ? monthSummary(current, previous, context) : null),
    [current, previous, context],
  );
  // The Overview values the month at ZenMoney's current rates, as its stats do: a rate table with
  // no historical days, so every conversion is today's rate and says so.
  const analytics = useMemo(
    (): AnalyticsContext => ({
      accountsById: ledger.accountsById,
      tagsById: ledger.tagsById,
      merchantsById: ledger.merchantsById,
      rates: buildRateTable({
        base: ledger.currency,
        instruments: ledger.instruments.values(),
        days: [],
        maxAgeDays: 0,
      }),
    }),
    [ledger],
  );
  const charts = useMemo(() => {
    if (!current || !previous) return null;
    const today = isoDate(new Date());
    const spending = spendingByDay(current, month, analytics, today);
    // the plan of the account the screen is filtered by, as its transactions are
    const plans = (markers ?? []).filter(
      (p) => account === undefined || p.incomeAccount === account || p.outcomeAccount === account,
    );
    return {
      income: monthBreakdown(current, month, "income", "category", analytics),
      expenses: monthBreakdown(current, month, "expense", "category", analytics),
      spending,
      planned: plannedByDay(
        plans,
        month,
        analytics,
        today,
        spending.at(-1)?.total ?? { units: 0, instrument: analytics.rates.base },
      ),
      before: spendingByDay(previous, shiftMonth(month, -1), analytics),
    };
  }, [current, previous, markers, account, month, analytics]);
  if (!current || !summary || !charts) return <OverviewSkeleton />;

  const main = ledger.currencyOf(ledger.currency);
  const before = formatComparedMonth(shiftMonth(month, -1), locale);
  const comparison = (stat: StatData) =>
    stat.change === null
      ? m.overview_no_comparison()
      : Math.round(stat.change * 100) === 0
        ? m.overview_same({ month: before })
        : m.overview_vs({ change: formatChange(stat.change, locale), month: before });
  const shown = day ? current.filter((t) => t.date === day) : current;
  const daysInMonth = Number(shiftDate(monthRange(month).to, -1).slice(8));
  const previousName = formatMonthInText(shiftMonth(month, -1), locale);
  const monthName = formatMonthInText(month, locale);

  return (
    <>
      <Card>
        <CardContent>
          <StatGroup>
            <Stat>
              <StatLabel>{m.overview_income()}</StatLabel>
              <StatValue>
                <ConvertedAmount
                  total={summary.income.total}
                  currency={main}
                  tone="income"
                  size="headline"
                />
              </StatValue>
              <StatDetail>{comparison(summary.income)}</StatDetail>
            </Stat>
            <Stat>
              <StatLabel>{m.overview_expenses()}</StatLabel>
              <StatValue>
                <ConvertedAmount total={summary.expenses.total} currency={main} size="headline" />
              </StatValue>
              <StatDetail>{comparison(summary.expenses)}</StatDetail>
            </Stat>
            {/* money that came back out of savings is a transfer to spend, not a negative saving */}
            <Stat>
              <StatLabel>
                {summary.savings.direction === "taken" ? m.overview_taken() : m.overview_saved()}
              </StatLabel>
              <StatValue>
                <ConvertedAmount
                  total={summary.savings.total}
                  currency={main}
                  tone={
                    movementTone[
                      summary.savings.direction === "taken" ? "from-savings" : "to-savings"
                    ]
                  }
                  size="headline"
                />
              </StatValue>
              <StatDetail>
                {summary.savings.direction === "taken"
                  ? m.overview_taken_detail()
                  : summary.savings.share === null
                    ? comparison(summary.savings)
                    : m.overview_of_income({
                        percent: formatPercent(summary.savings.share, locale),
                      })}
              </StatDetail>
            </Stat>
            <Stat>
              <StatLabel>{m.overview_left()}</StatLabel>
              <StatValue>
                <ConvertedAmount
                  total={summary.leftOver.total}
                  currency={main}
                  tone={summary.leftOver.total.money.units < 0 ? "negative" : "plain"}
                  size="headline"
                />
              </StatValue>
              <StatDetail>
                {summary.leftShare === null
                  ? comparison(summary.leftOver)
                  : m.overview_of_income({ percent: formatPercent(summary.leftShare, locale) })}
              </StatDetail>
            </Stat>
          </StatGroup>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{m.overview_spending()}</CardTitle>
          <CardAction className="flex items-center gap-4 type-label font-normal text-muted-foreground">
            <span className="flex items-center gap-2">
              <ChartSwatch color="var(--on-surface)" />
              {formatMonth(month, locale)}
            </span>
            {charts.planned.length > 0 && (
              <span className="flex items-center gap-2 max-sm:hidden">
                <ChartSwatch color="var(--on-surface)" shape="dashed" />
                {m.overview_planned()}
              </span>
            )}
            <span className="flex items-center gap-2 max-sm:hidden">
              <ChartSwatch color="var(--on-surface-variant)" shape="dashed" />
              {formatMonth(shiftMonth(month, -1), locale)}
            </span>
          </CardAction>
        </CardHeader>
        <CardContent>
          <SpendingChart
            current={charts.spending}
            planned={charts.planned}
            previous={charts.before}
            daysInMonth={daysInMonth}
            currency={main}
            monthName={monthName}
            previousName={previousName}
            day={day}
            onDayChange={pickDay}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{day ? formatDay(day, locale) : m.nav_transactions()}</CardTitle>
          <CardAction>
            {/* Pulled out by the button's own padding, so its label ends on the amounts' edge
                and the header keeps the title's height. */}
            {day ? (
              <Button
                variant="ghost"
                size="sm"
                className="-my-1.5 -mr-3.5"
                onClick={() => void navigate({ search: (prev) => ({ ...prev, day: undefined }) })}
              >
                <XIcon data-icon="inline-start" />
                {m.overview_clear_day()}
              </Button>
            ) : (
              <Button
                variant="ghost"
                size="sm"
                className="-my-1.5 -mr-3.5"
                render={<Link to="/transactions" search={{ account, month }} />}
                nativeButton={false}
              >
                {m.overview_all_transactions()}
              </Button>
            )}
          </CardAction>
        </CardHeader>
        <CardContent className="px-0">
          <OverviewTransactions
            key={`${month}:${day ?? ""}`}
            transactions={shown}
            ledger={ledger}
            account={account}
            month={month}
            monthCount={current.length}
            empty={
              <Empty className="py-0">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <TrayIcon />
                  </EmptyMedia>
                  <EmptyTitle>
                    {day
                      ? m.overview_empty_day_title()
                      : m.tx_empty_month_title({ month: monthName })}
                  </EmptyTitle>
                  <EmptyDescription>
                    {day ? m.overview_empty_day_description() : m.tx_empty_description()}
                  </EmptyDescription>
                </EmptyHeader>
                <EmptyContent>
                  <Button
                    render={<Link to="/transactions" search={{ account, month, open: "new" }} />}
                    nativeButton={false}
                  >
                    <PlusIcon data-icon="inline-start" />
                    {m.transactions_new()}
                  </Button>
                </EmptyContent>
              </Empty>
            }
          />
        </CardContent>
      </Card>

      <div className="grid gap-3 max-sm:gap-2 xl:grid-cols-2">
        {(
          [
            [m.overview_came_from(), charts.income, m.overview_income()],
            [m.overview_went(), charts.expenses, m.overview_expenses()],
          ] as const
        ).map(([heading, b, caption]) => (
          <Card key={heading}>
            <CardHeader>
              <CardTitle>{heading}</CardTitle>
            </CardHeader>
            <CardContent>
              <BreakdownBlock
                breakdown={b}
                ledger={ledger}
                title={caption}
                detail={formatMonth(month, locale)}
                donutSize={200}
              />
            </CardContent>
          </Card>
        ))}
      </div>
    </>
  );
}

function OverviewSkeleton() {
  return (
    <div className="flex flex-col gap-3 max-sm:gap-2" aria-busy aria-label={m.status_loading()}>
      <Card>
        <CardContent className="grid grid-cols-2 gap-8 sm:grid-cols-[repeat(auto-fit,minmax(11rem,1fr))]">
          {[0, 1, 2, 3].map((stat) => (
            <div key={stat} className="flex flex-col gap-2">
              <Skeleton className="h-4 w-16" />
              <Skeleton className="h-8 w-32" />
              <Skeleton className="h-4 w-24" />
            </div>
          ))}
        </CardContent>
      </Card>
      <Card>
        <CardContent className="flex flex-col">
          {[0, 1, 2, 3].map((row) => (
            <div key={row} className="flex h-row items-center gap-4">
              <Skeleton className="size-chip rounded-full" />
              <Skeleton className="h-4 flex-1" />
              <Skeleton className="h-4 w-20" />
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
