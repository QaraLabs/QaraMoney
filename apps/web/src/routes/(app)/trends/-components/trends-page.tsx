import { WarningIcon } from "@phosphor-icons/react";
import { getRouteApi } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { useMemo, useState } from "react";

import { Amount } from "#/components/money/amount.tsx";
import { DeltaPill } from "#/components/money/delta-pill.tsx";
import { ValuedAmount } from "#/components/money/valued-amount.tsx";
import { Page, PageHeader, PageHeaderControls, PageHeaderTitle } from "#/components/page.tsx";
import { SegmentedControl } from "#/components/segmented-control.tsx";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import { Skeleton } from "#/components/ui/skeleton.tsx";
import { ToggleGroupItem } from "#/components/ui/toggle-group.tsx";
import { syncErrorMessage } from "#/features/sync-status/index.ts";
import { useAnalyticsData } from "#/hooks/use-analytics-data.ts";
import { useLedger, type Ledger } from "#/hooks/use-ledger.ts";
import { hiddenGroups } from "#/lib/device-preferences.ts";
import { formatDate } from "#/lib/format-date.ts";
import { formatPercent } from "#/lib/format-percent.ts";
import { localeAtom } from "#/lib/locale.ts";
import { ratio, subtractMoney, sumMoney } from "#/lib/money.ts";
import { currentMonth, isoDate, monthOf, monthRange } from "#/lib/month.ts";
import { shiftDate } from "#/lib/rates.ts";
import { ACCOUNT_GROUPS, type AccountGroup } from "#/shared/api/zenmoney/accounts.ts";
import type { Instrument } from "#/shared/api/zenmoney/instruments.ts";
import { useReminderMarkers } from "#/shared/api/zenmoney/reminders.ts";
import { useSyncNow } from "#/shared/api/zenmoney/sync.ts";
import { useTransactions } from "#/shared/api/zenmoney/transactions.ts";
import { m } from "#/shared/i18n/messages.js";

import {
  balanceHistoryRows,
  cashflowByMonth,
  netWorthByMonth,
  trendMonths,
} from "../-lib/trends.ts";
import { loanProgress } from "../-lib/loans.ts";
import { TREND_RANGES, type TrendRange } from "../-lib/view.ts";
import { BalanceHistory } from "./balance-history.tsx";
import { CashflowChart } from "./cashflow-chart.tsx";
import { LoansCard } from "./loans-card.tsx";
import { NetWorthChart } from "./net-worth-chart.tsx";

// Trends (DESIGN.md, Trends): net worth by month, income against expenses with the amount kept,
// and balance history, over the range in the URL. The range is the page's one switch.

const route = getRouteApi("/(app)/trends/");

export function TrendsPage() {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const state = useLedger();
  const syncNow = useSyncNow();
  const range = search.range ?? "1Y";
  // everything is valued in the main currency, which always has its instrument row
  const base = state.ledger?.instruments.get(state.ledger.currency);

  return (
    <Page>
      <PageHeader>
        <PageHeaderTitle>{m.nav_trends()}</PageHeaderTitle>
        <PageHeaderControls>
          <SegmentedControl
            aria-label={m.analytics_range()}
            className="max-sm:w-full"
            values={TREND_RANGES}
            value={range}
            onValueChange={(next) =>
              void navigate({
                search: (prev) => ({ ...prev, range: next === "1Y" ? undefined : next }),
                replace: true,
              })
            }
          >
            <ToggleGroupItem value="1Y">1Y</ToggleGroupItem>
            <ToggleGroupItem value="3Y">3Y</ToggleGroupItem>
            <ToggleGroupItem value="All">{m.period_all_short()}</ToggleGroupItem>
          </SegmentedControl>
        </PageHeaderControls>
      </PageHeader>
      {base && state.status === "ready" ? (
        <TrendsContent ledger={state.ledger} base={base} range={range} />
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
        <TrendsSkeleton />
      )}
    </Page>
  );
}

function TrendsSkeleton() {
  return (
    <div className="flex flex-col gap-3 max-sm:gap-2" aria-busy aria-label={m.status_loading()}>
      <Card>
        <CardContent className="flex flex-col gap-6">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-72 w-full" />
        </CardContent>
      </Card>
      <Card>
        <CardContent>
          <Skeleton className="h-56 w-full" />
        </CardContent>
      </Card>
    </div>
  );
}

export const groupLabel = (group: AccountGroup): string =>
  ({
    accounts: m.accounts_group_accounts(),
    savings: m.accounts_group_savings(),
    debts: m.analytics_group_debts(),
    loans: m.accounts_group_loans(),
  })[group];

function TrendsContent({
  ledger,
  base,
  range,
}: {
  ledger: Ledger;
  base: Instrument;
  range: TrendRange;
}) {
  const locale = useSelector(localeAtom);
  // the groups whose balances are hidden on this device (DESIGN.md, Hiding balances)
  const hiddenList = useSelector(hiddenGroups.atom);
  const concealed = useMemo(
    () => new Set(ACCOUNT_GROUPS.filter((g) => hiddenList.includes(g))),
    [hiddenList],
  );
  const today = isoDate(new Date());
  const now = currentMonth();
  const all = useMemo(() => [...ledger.accountsById.values()], [ledger]);
  const [offGroups, setOffGroups] = useState<ReadonlySet<AccountGroup>>(new Set());

  const everything = useTransactions().data;
  const markers = useReminderMarkers({ from: today }).data;
  const loansHidden = useSelector(hiddenGroups.atom, (groups) => groups.includes("loans"));
  // the first month anything happened, for All: the list is newest first
  const oldest = everything?.at(-1)?.date;
  const firstMonth = oldest === undefined ? null : monthOf(oldest);
  const months = useMemo(() => trendMonths(range, now, firstMonth), [range, now, firstMonth]);
  const first = months[0] ?? now;
  const { transactions, ctx } = useAnalyticsData(ledger, base, first, now, today);

  const data = useMemo(() => {
    if (!transactions) return null;
    return {
      worth: netWorthByMonth(all, transactions, months, ctx.rates, today),
      flows: cashflowByMonth(transactions, months, ctx),
      history: balanceHistoryRows(
        all,
        transactions,
        { from: monthRange(first).from, to: shiftDate(today, 1) },
        ctx.rates,
      ),
    };
  }, [transactions, all, months, ctx, today, first]);

  const loans = useMemo(
    () => (everything && markers ? loanProgress(all, everything, markers, today) : []),
    [all, everything, markers, today],
  );

  if (!data) return <TrendsSkeleton />;
  const currency = ledger.currencyOf(base.id);
  const lastWorth = data.worth.at(-1);
  const firstWorth = data.worth[0];
  const change = lastWorth && firstWorth ? subtractMoney(lastWorth.total, firstWorth.total) : null;
  const income = sumMoney(
    base.id,
    data.flows.map((f) => f.income),
  );
  const kept = sumMoney(
    base.id,
    data.flows.map((f) => f.kept),
  );
  const keptShare = ratio(kept, income);
  // net worth includes every group, so it is dots while any group in it is hidden
  const hidden = data.worth.some((w) =>
    [...concealed].some((g) => (w.byGroup.get(g)?.units ?? 0) !== 0),
  );

  return (
    <>
      <Card>
        <CardContent className="flex flex-col gap-6">
          <div className="flex flex-col gap-2">
            <div className="type-body text-muted-foreground">
              {m.analytics_net_worth_on({ date: formatDate(lastWorth?.date ?? today, locale) })}
            </div>
            {lastWorth && (
              <div className="flex flex-wrap items-center gap-3">
                <ValuedAmount
                  value={lastWorth.total}
                  rates={lastWorth.rates}
                  currency={currency}
                  tone={lastWorth.total.units < 0 ? "negative" : "plain"}
                  size="display"
                  hidden={hidden}
                />
                {change && (
                  <DeltaPill tone={change.units < 0 ? "negative" : "income"}>
                    <Amount
                      value={change}
                      currency={currency}
                      tone={change.units < 0 ? "negative" : "income"}
                      size="label"
                      hidden={hidden}
                    />
                  </DeltaPill>
                )}
              </div>
            )}
          </div>
          <NetWorthChart
            worth={data.worth}
            currency={currency}
            concealed={concealed}
            off={offGroups}
            onToggle={(group, on) =>
              setOffGroups((prev) => {
                const next = new Set(prev);
                if (on) next.delete(group);
                else next.add(group);
                return next;
              })
            }
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{m.analytics_cashflow()}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div>
            <DeltaPill tone={kept.units < 0 ? "negative" : "income"}>
              <Amount
                value={kept}
                currency={currency}
                tone={kept.units < 0 ? "negative" : "income"}
                size="label"
              />
              {keptShare !== null && (
                <span>· {m.analytics_kept_share({ share: formatPercent(keptShare, locale) })}</span>
              )}
            </DeltaPill>
          </div>
          <CashflowChart flows={data.flows} currency={currency} />
        </CardContent>
      </Card>

      <BalanceHistory
        history={data.history}
        ledger={ledger}
        currency={currency}
        concealed={concealed}
      />

      <LoansCard loans={loans} ledger={ledger} hidden={loansHidden} />
    </>
  );
}
