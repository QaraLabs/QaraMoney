import { useHotkey } from "@tanstack/react-hotkeys";
import { getRouteApi, Link } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  InboxIcon,
  PlusIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { useMemo } from "react";

import { ConvertedAmount } from "#/components/money/converted-amount.tsx";
import { PageHeader, PageHeaderActions, PageHeaderTitle } from "#/components/page-header.tsx";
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
import { Tooltip } from "#/components/ui/tooltip.tsx";
import { syncErrorMessage } from "#/features/sync-status/index.ts";
import { TransactionRow } from "#/features/transaction-row/index.ts";
import { useLedger, type Ledger } from "#/hooks/use-ledger.ts";
import { formatMonth, formatMonthInText } from "#/lib/format-date.ts";
import { formatPercent } from "#/lib/format-percent.ts";
import { localeAtom } from "#/lib/locale.ts";
import { currentMonth, monthRange, shiftMonth, type Month } from "#/lib/month.ts";
import { shortcuts, useShortcutCaps } from "#/lib/shortcuts.ts";
import { useSyncNow } from "#/shared/api/zenmoney/sync.ts";
import { useTransactions } from "#/shared/api/zenmoney/transactions.ts";
import { m } from "#/shared/i18n/messages.js";

import { breakdown, monthSummary, type Stat as StatData } from "../-lib/month-summary.ts";
import { BreakdownList } from "./breakdown-list.tsx";

const route = getRouteApi("/(app)/overview/");
const LATEST = 8;

export function OverviewPage() {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const locale = useSelector(localeAtom);
  const caps = useShortcutCaps();
  const month = search.month ?? currentMonth();
  const state = useLedger();
  const syncNow = useSyncNow();

  const go = (count: number) =>
    void navigate({ search: (prev) => ({ ...prev, month: shiftMonth(month, count) }) });
  useHotkey(shortcuts.previousMonth, () => go(-1));
  useHotkey(shortcuts.nextMonth, () => go(1));

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto">
      <PageHeader className="pr-0">
        <PageHeaderTitle>{m.nav_overview()}</PageHeaderTitle>
        <PageHeaderActions>
          <div className="flex items-center gap-1 rounded-lg p-0.5 ring-1 ring-border">
            <Tooltip content={m.ui_previous_month()} shortcut={caps(shortcuts.previousMonth)}>
              <Button
                variant="ghost"
                size="icon-compact"
                aria-label={m.ui_previous_month()}
                onClick={() => go(-1)}
              >
                <ChevronLeftIcon />
              </Button>
            </Tooltip>
            <h2 className="min-w-32 text-center type-body" aria-live="polite">
              {formatMonth(month, locale)}
            </h2>
            <Tooltip content={m.ui_next_month()} shortcut={caps(shortcuts.nextMonth)}>
              <Button
                variant="ghost"
                size="icon-compact"
                aria-label={m.ui_next_month()}
                onClick={() => go(1)}
              >
                <ChevronRightIcon />
              </Button>
            </Tooltip>
          </div>
        </PageHeaderActions>
      </PageHeader>
      {state.status === "ready" ? (
        <Month ledger={state.ledger} month={month} />
      ) : state.status === "error" ? (
        <Card size="sm">
          <CardContent>
            <Alert variant="destructive">
              <TriangleAlertIcon />
              <AlertTitle>{m.region_error_title()}</AlertTitle>
              <AlertDescription>{syncErrorMessage(state.error.code)}</AlertDescription>
              <AlertAction>
                <Button variant="secondary" size="compact" onClick={() => syncNow.mutate()}>
                  {m.sync_retry()}
                </Button>
              </AlertAction>
            </Alert>
          </CardContent>
        </Card>
      ) : (
        <OverviewSkeleton />
      )}
    </div>
  );
}

function Month({ ledger, month }: { ledger: Ledger; month: Month }) {
  const { account } = route.useSearch();
  const locale = useSelector(localeAtom);
  const current = useTransactions({ account, ...monthRange(month) }).data;
  const previous = useTransactions({ account, ...monthRange(shiftMonth(month, -1)) }).data;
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
  const income = useMemo(
    () => (current ? breakdown(current, "income", context, ledger.tagsById) : null),
    [current, context, ledger],
  );
  const expenses = useMemo(
    () => (current ? breakdown(current, "expense", context, ledger.tagsById) : null),
    [current, context, ledger],
  );
  if (!current || !summary || !income || !expenses) return <OverviewSkeleton />;

  const main = ledger.currencyOf(ledger.currency);
  const comparison = (stat: StatData) =>
    stat.change === null
      ? m.overview_no_comparison()
      : Math.round(stat.change * 100) === 0
        ? m.overview_same()
        : stat.change > 0
          ? m.overview_more({ percent: formatPercent(stat.change, locale) })
          : m.overview_less({ percent: formatPercent(-stat.change, locale) });
  const latest = current.slice(0, LATEST);
  const monthName = formatMonthInText(month, locale);

  return (
    <>
      <Card size="sm">
        <CardContent>
          <StatGroup>
            <Stat>
              <StatLabel>{m.overview_income()}</StatLabel>
              <StatValue>
                <ConvertedAmount
                  total={summary.income.total}
                  currency={main}
                  tone="income"
                  size="title"
                />
              </StatValue>
              <StatDetail>{comparison(summary.income)}</StatDetail>
            </Stat>
            <Stat>
              <StatLabel>{m.overview_expenses()}</StatLabel>
              <StatValue>
                <ConvertedAmount total={summary.expenses.total} currency={main} size="title" />
              </StatValue>
              <StatDetail>{comparison(summary.expenses)}</StatDetail>
            </Stat>
            <Stat>
              <StatLabel>{m.overview_saved()}</StatLabel>
              <StatValue>
                <ConvertedAmount
                  total={summary.movedToSavings.total}
                  currency={main}
                  tone="savings"
                  size="title"
                />
              </StatValue>
              <StatDetail>
                {summary.savedShare === null
                  ? comparison(summary.movedToSavings)
                  : m.overview_of_income({ percent: formatPercent(summary.savedShare, locale) })}
              </StatDetail>
            </Stat>
            <Stat>
              <StatLabel>{m.overview_left()}</StatLabel>
              <StatValue>
                <ConvertedAmount
                  total={summary.leftOver.total}
                  currency={main}
                  tone={summary.leftOver.total.money.units < 0 ? "negative" : "plain"}
                  size="title"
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

      <Card size="sm">
        <CardHeader>
          <CardTitle>{m.overview_latest({ month: monthName })}</CardTitle>
          <CardAction>
            {/* Pulled out by the button's own padding, so its label ends on the amounts' edge
                and the header keeps the title's height. */}
            <Button
              variant="ghost"
              size="compact"
              className="-my-1 -mr-3"
              render={<Link to="/transactions" search={{ account, month }} />}
            >
              {m.overview_all_transactions()}
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent className="flex flex-col gap-0.5 px-1">
          {latest.length === 0 ? (
            <Empty className="p-4">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <InboxIcon />
                </EmptyMedia>
                <EmptyTitle>{m.tx_empty_month_title({ month: monthName })}</EmptyTitle>
                <EmptyDescription>{m.tx_empty_description()}</EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button
                  size="compact"
                  leadingIcon={PlusIcon}
                  render={<Link to="/transactions" search={{ account, month, open: "new" }} />}
                >
                  {m.transactions_new()}
                </Button>
              </EmptyContent>
            </Empty>
          ) : (
            latest.map((t) => (
              <TransactionRow
                key={t.id}
                transaction={t}
                ledger={ledger}
                render={<Link to="/transactions" search={{ account, month, open: t.id }} />}
              />
            ))
          )}
        </CardContent>
      </Card>

      <div className="grid gap-2 lg:grid-cols-2">
        <BreakdownList
          title={m.overview_came_from()}
          breakdown={income}
          ledger={ledger}
          tone="income"
        />
        <BreakdownList
          title={m.overview_went()}
          breakdown={expenses}
          ledger={ledger}
          tone="plain"
        />
      </div>
    </>
  );
}

function OverviewSkeleton() {
  return (
    <div className="flex flex-col gap-2" aria-busy aria-label={m.status_loading()}>
      <Card size="sm">
        <CardContent className="grid grid-cols-2 gap-6 sm:grid-cols-[repeat(auto-fit,minmax(10rem,1fr))]">
          {[0, 1, 2, 3].map((stat) => (
            <div key={stat} className="flex flex-col gap-2">
              <Skeleton className="h-3 w-16" />
              <Skeleton className="h-6 w-28" />
              <Skeleton className="h-3 w-24" />
            </div>
          ))}
        </CardContent>
      </Card>
      <Card size="sm">
        <CardContent className="flex flex-col">
          {[0, 1, 2, 3].map((row) => (
            <div key={row} className="flex h-row items-center gap-3">
              <Skeleton className="size-7 rounded-full" />
              <Skeleton className="h-3.5 flex-1" />
              <Skeleton className="h-3.5 w-20" />
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
