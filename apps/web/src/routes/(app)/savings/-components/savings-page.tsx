import { PiggyBankIcon, WarningIcon } from "@phosphor-icons/react";
import { useQueryClient } from "@tanstack/react-query";
import { getRouteApi, Link } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { useMemo, useState } from "react";

import { ChartLegend, ChartLegendItem } from "#/components/charts/chart-legend.tsx";
import { money as paint } from "#/components/charts/chart-theme.ts";
import { Amount } from "#/components/money/amount.tsx";
import { DeltaPill } from "#/components/money/delta-pill.tsx";
import { ValuedAmount } from "#/components/money/valued-amount.tsx";
import { Page, PageHeader, PageHeaderControls, PageHeaderTitle } from "#/components/page.tsx";
import { SegmentedControl } from "#/components/segmented-control.tsx";
import { Stat, StatGroup, StatLabel, StatValue } from "#/components/stat.tsx";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card, CardContent } from "#/components/ui/card.tsx";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "#/components/ui/empty.tsx";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "#/components/ui/select.tsx";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "#/components/ui/sheet.tsx";
import { Skeleton } from "#/components/ui/skeleton.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { ToggleGroupItem } from "#/components/ui/toggle-group.tsx";
import { syncErrorMessage } from "#/features/sync-status/index.ts";
import { TransactionRow } from "#/features/transaction-row/index.ts";
import { useLedger, type Ledger } from "#/hooks/use-ledger.ts";
import { hiddenGroups, savingsSet } from "#/lib/device-preferences.ts";
import { formatDate } from "#/lib/format-date.ts";
import { formatPercent } from "#/lib/format-percent.ts";
import { localeAtom } from "#/lib/locale.ts";
import { sumMoney } from "#/lib/money.ts";
import { isoDate, monthOf } from "#/lib/month.ts";
import { ratesKeys, useRateTable } from "#/shared/api/rates/queries.ts";
import type { Account } from "#/shared/api/zenmoney/accounts.ts";
import type { Instrument } from "#/shared/api/zenmoney/instruments.ts";
import { useSyncNow } from "#/shared/api/zenmoney/sync.ts";
import { useTransactions } from "#/shared/api/zenmoney/transactions.ts";
import { m } from "#/shared/i18n/messages.js";

import {
  defaultSavingsIds,
  firstSavingsDate,
  interestTagIds,
  savingsAccounts,
  savingsHeadline,
  savingsMovements,
  savingsPeriod,
  savingsSampling,
  savingsSeries,
  savingsWaterfall,
} from "../-lib/savings.ts";
import {
  GROWTH_VIEWS,
  SAVINGS_PERIODS,
  type GrowthView,
  type SavingsPeriod,
  type WaterfallKind,
} from "../-lib/view.ts";
import { GrowthChart, growthParts, type GrowthSeries } from "./growth-chart.tsx";
import { Movements } from "./movements.tsx";
import { SavingsAccounts, SavingsSetDialog } from "./savings-accounts.tsx";
import { bucketLabel, WhatChanged } from "./what-changed.tsx";

const route = getRouteApi("/(app)/savings/");
type SavingsSearch = Partial<ReturnType<typeof route.useSearch>>;

export function SavingsPage() {
  const state = useLedger();
  const syncNow = useSyncNow();
  return (
    <Page>
      {state.status === "ready" ? (
        <Savings ledger={state.ledger} />
      ) : (
        <>
          <PageHeader>
            <PageHeaderTitle>{m.nav_savings()}</PageHeaderTitle>
          </PageHeader>
          {state.status === "error" ? (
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
            <SavingsSkeleton />
          )}
        </>
      )}
    </Page>
  );
}

const periodLabel = (period: SavingsPeriod): string =>
  ({
    "1M": m.period_1m(),
    "3M": m.period_3m(),
    YTD: m.period_ytd(),
    "1Y": m.period_1y(),
    All: m.period_all(),
  })[period];

function Savings({ ledger }: { ledger: Ledger }) {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const chosen = useSelector(savingsSet.atom);
  const [editing, setEditing] = useState(false);

  const periodKey = search.period ?? "1Y";
  const view: GrowthView = search.view ?? "total";
  const accounts = useMemo(() => [...ledger.accountsById.values()], [ledger]);
  const savingsIds = useMemo(
    () =>
      chosen === null
        ? defaultSavingsIds(accounts)
        : new Set(chosen.filter((id) => ledger.accountsById.has(id))),
    [chosen, accounts, ledger],
  );
  // The display currency: the main one, or any currency the savings are held in.
  const currencyIds = useMemo(() => {
    const ids = [ledger.currency];
    for (const id of savingsIds) {
      const instrument = ledger.accountsById.get(id)?.instrument;
      if (instrument !== undefined && !ids.includes(instrument)) ids.push(instrument);
    }
    // only currencies with an instrument row can be a rate table's base
    return ids.filter((id) => ledger.instruments.has(id));
  }, [ledger, savingsIds]);
  const currencyId =
    currencyIds.find((id) => ledger.currencyOf(id).shortTitle === search.currency) ??
    ledger.currency;
  const currency = ledger.currencyOf(currencyId);
  const base = ledger.instruments.get(currencyId);

  const set = (patch: SavingsSearch) =>
    void navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true });

  const header = (
    <PageHeader>
      <PageHeaderTitle>{m.nav_savings()}</PageHeaderTitle>
      {/* on a phone one row under the title: the periods share what the currency leaves */}
      <PageHeaderControls className="max-sm:flex-nowrap">
        <SegmentedControl
          aria-label={m.savings_period()}
          className="max-sm:min-w-0 max-sm:flex-1"
          values={SAVINGS_PERIODS}
          value={periodKey}
          onValueChange={(period) => set({ period: period === "1Y" ? undefined : period })}
        >
          {SAVINGS_PERIODS.map((p) => (
            <ToggleGroupItem key={p} value={p} aria-label={periodLabel(p)}>
              {p === "All" ? m.period_all_short() : p}
            </ToggleGroupItem>
          ))}
        </SegmentedControl>
        {currencyIds.length > 1 && (
          <Select
            items={currencyIds.map((id) => ({
              value: ledger.currencyOf(id).shortTitle,
              label: ledger.currencyOf(id).shortTitle,
            }))}
            value={currency.shortTitle}
            onValueChange={(code: string | null) =>
              code &&
              set({
                currency: code === ledger.currencyOf(ledger.currency).shortTitle ? undefined : code,
              })
            }
          >
            <SelectTrigger size="sm" aria-label={m.savings_currency()} className="w-28 max-sm:w-24">
              <SelectValue />
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              <SelectGroup>
                {currencyIds.map((id) => (
                  <SelectItem key={id} value={ledger.currencyOf(id).shortTitle}>
                    {ledger.currencyOf(id).shortTitle}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        )}
      </PageHeaderControls>
    </PageHeader>
  );

  const dialog = (
    <SavingsSetDialog
      open={editing}
      onOpenChange={setEditing}
      ledger={ledger}
      savingsIds={savingsIds}
    />
  );

  if (savingsIds.size === 0)
    return (
      <>
        {header}
        <Card>
          <CardContent>
            <Empty className="py-10">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <PiggyBankIcon />
                </EmptyMedia>
                <EmptyTitle>{m.savings_empty_title()}</EmptyTitle>
                <EmptyDescription>{m.savings_empty_description()}</EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button onClick={() => setEditing(true)}>{m.savings_set_choose()}</Button>
              </EmptyContent>
            </Empty>
          </CardContent>
        </Card>
        {dialog}
      </>
    );

  if (!base)
    return (
      <>
        {header}
        <SavingsSkeleton />
      </>
    );

  return (
    <SavingsBody
      ledger={ledger}
      base={base}
      periodKey={periodKey}
      view={view}
      openBucket={search.bucket}
      savingsIds={savingsIds}
      accounts={accounts}
      header={header}
      dialog={dialog}
      onEdit={() => setEditing(true)}
      set={set}
    />
  );
}

/** The screen once the display currency is known: rates, the numbers and the five blocks. */
function SavingsBody({
  ledger,
  base,
  periodKey,
  view,
  openBucket,
  savingsIds,
  accounts,
  header,
  dialog,
  onEdit,
  set,
}: {
  ledger: Ledger;
  base: Instrument;
  periodKey: SavingsPeriod;
  view: GrowthView;
  openBucket: WaterfallKind | undefined;
  savingsIds: ReadonlySet<string>;
  accounts: readonly Account[];
  header: React.ReactNode;
  dialog: React.ReactNode;
  onEdit: () => void;
  set: (patch: SavingsSearch) => void;
}) {
  const locale = useSelector(localeAtom);
  const hidden = useSelector(hiddenGroups.atom, (groups) => groups.includes("savings"));
  const queryClient = useQueryClient();
  const transactions = useTransactions().data;
  const interestTags = useMemo(() => interestTagIds(ledger.tags), [ledger]);
  const currencyId = base.id;
  const currency = ledger.currencyOf(currencyId);
  const today = isoDate(new Date());
  const first = useMemo(
    () => (transactions ? firstSavingsDate(transactions, savingsIds) : null),
    [transactions, savingsIds],
  );
  const { from, to } = savingsPeriod(periodKey, today, first);
  const sampling = useMemo(() => savingsSampling({ from, to }), [from, to]);
  const rates = useRateTable({
    base,
    instruments: ledger.instruments,
    dates: sampling.dates,
    step: sampling.step,
    today,
  });

  const data = useMemo(() => {
    if (!transactions) return null;
    const input = {
      accounts,
      transactions,
      savingsIds,
      interestTags,
      period: { from, to },
      rates: rates.table,
    };
    const series = savingsSeries(input);
    return {
      series,
      headline: savingsHeadline(series),
      waterfall: savingsWaterfall(input),
      movements: savingsMovements(input),
      accounts: savingsAccounts(series, rates.table),
    };
  }, [transactions, accounts, savingsIds, interestTags, from, to, rates.table]);

  const parts = useMemo(
    () => (data ? growthParts(data.series, view, ledger.currencyOf) : []),
    [data, view, ledger],
  );
  // every series starts shown; the legend hides them by key
  const [off, setOff] = useState<ReadonlySet<GrowthSeries>>(new Set());
  const shown = useMemo(() => {
    const all: GrowthSeries[] = [
      "value",
      "contributed",
      "growth",
      ...parts.map((p) => `part:${p.id}` as const),
    ];
    return new Set(all.filter((s) => !off.has(s)));
  }, [parts, off]);
  const toggle = (key: GrowthSeries, on: boolean) =>
    setOff((prev) => {
      const next = new Set(prev);
      if (on) next.delete(key);
      else next.add(key);
      return next;
    });

  if (!data)
    return (
      <>
        {header}
        <SavingsSkeleton />
      </>
    );

  const { headline, waterfall } = data;
  const bucket = (kind: WaterfallKind) =>
    waterfall.buckets.find((b) => b.kind === kind)?.value ?? { units: 0, instrument: currencyId };
  const netContributions = sumMoney(currencyId, [bucket("contributions"), bucket("withdrawals")]);
  const interest = bucket("interest");
  const exchange = bucket("exchange-rate");
  const opened = openBucket ? waterfall.buckets.find((b) => b.kind === openBucket) : undefined;
  const byId = new Map((transactions ?? []).map((t) => [t.id, t]));

  return (
    <>
      {header}
      {!rates.pending && rates.missing.length > 0 && (
        <Alert>
          <WarningIcon />
          <AlertTitle>{m.rates_missing_title()}</AlertTitle>
          <AlertDescription>
            {m.rates_missing_description({ count: rates.missing.length })}
          </AlertDescription>
          <AlertAction>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void queryClient.refetchQueries({ queryKey: ratesKeys.all })}
            >
              {m.sync_retry()}
            </Button>
          </AlertAction>
        </Alert>
      )}

      <Card>
        <CardContent className="@container flex flex-col gap-6">
          {/* the stats sit beside the total when there is room, under it when there is not */}
          <div className="grid items-start gap-x-10 gap-y-6 @4xl:grid-cols-[auto_minmax(0,1fr)]">
            <div className="flex min-w-0 flex-col gap-2">
              <div className="type-body text-muted-foreground">
                {m.savings_total_on({ date: formatDate(waterfall.closing.date, locale) })}
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <ValuedAmount
                  value={headline.total}
                  rates={headline.rates}
                  currency={currency}
                  size="display"
                  hidden={hidden}
                />
                <DeltaPill tone={headline.change.units < 0 ? "negative" : "savings"}>
                  <Amount
                    value={headline.change}
                    currency={currency}
                    tone={headline.change.units < 0 ? "negative" : "savings"}
                    size="label"
                    signed
                    hidden={hidden}
                  />
                  {headline.changeRatio !== null && (
                    <span>· {formatPercent(headline.changeRatio, locale)}</span>
                  )}
                </DeltaPill>
              </div>
            </div>
            <StatGroup layout="rows" className="min-w-0 sm:grid-cols-3 @4xl:ml-auto @4xl:max-w-2xl">
              <Stat>
                <StatLabel>{m.savings_net_contributions()}</StatLabel>
                <StatValue>
                  <Amount
                    value={netContributions}
                    currency={currency}
                    tone={netContributions.units < 0 ? "plain" : "savings"}
                    signed
                    size="title"
                    hidden={hidden}
                  />
                </StatValue>
              </Stat>
              <Stat>
                <StatLabel>{m.savings_bucket_interest()}</StatLabel>
                <StatValue>
                  <Amount
                    value={interest}
                    currency={currency}
                    tone="income"
                    size="title"
                    hidden={hidden}
                  />
                </StatValue>
              </Stat>
              <Stat>
                <StatLabel>{m.savings_exchange_rates()}</StatLabel>
                <StatValue>
                  <Amount
                    value={exchange}
                    currency={currency}
                    tone="plain"
                    signed
                    size="title"
                    hidden={hidden}
                  />
                </StatValue>
              </Stat>
            </StatGroup>
          </div>

          {/* The split keeps one place and size whatever the legend holds: at the row's end from
              `sm`, a full row above it on a phone. The legend is one line that scrolls, so neither
              a view nor a chip moves the plot. */}
          <div className="flex items-center gap-3 max-sm:flex-col max-sm:items-stretch max-sm:gap-2">
            <ChartLegend aria-label={m.chart_legend()} className="flex-1">
              <ChartLegendItem
                color={paint.savings}
                pressed={shown.has("value")}
                onPressedChange={(on) => toggle("value", on)}
              >
                {m.savings_value()}
              </ChartLegendItem>
              <ChartLegendItem
                color={paint.muted}
                shape="dashed"
                pressed={shown.has("contributed")}
                onPressedChange={(on) => toggle("contributed", on)}
              >
                {m.savings_contributed()}
              </ChartLegendItem>
              {view === "total" ? (
                <ChartLegendItem
                  color={paint.savings}
                  shape="block"
                  pressed={shown.has("growth")}
                  onPressedChange={(on) => toggle("growth", on)}
                >
                  {m.savings_growth()}
                </ChartLegendItem>
              ) : (
                parts.map((p) => (
                  <ChartLegendItem
                    key={p.id}
                    color={p.color}
                    shape="block"
                    pressed={shown.has(`part:${p.id}`)}
                    onPressedChange={(on) => toggle(`part:${p.id}`, on)}
                  >
                    {p.label}
                  </ChartLegendItem>
                ))
              )}
            </ChartLegend>
            <SegmentedControl
              aria-label={m.savings_split()}
              className="shrink-0 max-sm:order-first max-sm:w-full"
              values={GROWTH_VIEWS}
              value={view}
              onValueChange={(next) => set({ view: next === "total" ? undefined : next })}
            >
              <ToggleGroupItem value="total">{m.savings_view_total()}</ToggleGroupItem>
              <ToggleGroupItem value="account">{m.savings_view_account()}</ToggleGroupItem>
              <ToggleGroupItem value="currency">{m.savings_view_currency()}</ToggleGroupItem>
            </SegmentedControl>
          </div>

          {/* while rates load, a note floats over the top of the plot instead of taking a row */}
          <div className="relative">
            <GrowthChart
              series={data.series}
              view={view}
              parts={parts}
              shown={shown}
              currency={currency}
              hidden={hidden}
            />
            {rates.pending && (
              <span className="absolute top-0 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full bg-surface-raised px-3 py-1 type-label font-normal text-muted-foreground">
                <Spinner className="size-3.5" />
                {m.rates_loading()}
              </span>
            )}
          </div>
        </CardContent>
      </Card>

      {/* one row, one height: Movements fits What changed and scrolls inside it */}
      <div className="grid gap-3 max-sm:gap-2 xl:grid-cols-2">
        <WhatChanged
          waterfall={waterfall}
          currency={currency}
          hidden={hidden}
          onOpen={(kind) => set({ bucket: kind })}
        />
        <Movements
          movements={data.movements}
          ledger={ledger}
          currency={currencyId}
          hidden={hidden}
        />
      </div>

      <SavingsAccounts
        rows={data.accounts}
        ledger={ledger}
        currency={currency}
        periodLabel={periodKey === "All" ? m.period_all_short() : periodKey}
        hidden={hidden}
        onEdit={onEdit}
      />
      {dialog}

      <Sheet
        open={opened !== undefined}
        onOpenChange={(open) => !open && set({ bucket: undefined })}
      >
        <SheetContent className="flex flex-col gap-0 data-[side=right]:w-pane data-[side=right]:max-w-full">
          {opened && (
            <>
              <SheetHeader>
                <SheetTitle>{bucketLabel(opened.kind)}</SheetTitle>
                <SheetDescription render={<div />}>
                  <ValuedAmount
                    value={opened.value}
                    rates={opened.rates}
                    currency={currency}
                    signed
                    hidden={hidden}
                  />
                </SheetDescription>
              </SheetHeader>
              <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-3 pb-4">
                {opened.transactionIds.length === 0 ? (
                  <p className="px-3 py-2 text-muted-foreground">
                    {opened.kind === "exchange-rate"
                      ? m.savings_bucket_market()
                      : m.savings_bucket_none()}
                  </p>
                ) : (
                  opened.transactionIds.map((id) => {
                    const t = byId.get(id);
                    return (
                      t && (
                        <TransactionRow
                          key={id}
                          transaction={t}
                          ledger={ledger}
                          render={
                            <Link
                              to="/transactions"
                              search={{ month: monthOf(t.date), open: t.id }}
                            />
                          }
                        />
                      )
                    );
                  })
                )}
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}

function SavingsSkeleton() {
  return (
    <div className="flex flex-col gap-3 max-sm:gap-2" aria-busy aria-label={m.status_loading()}>
      <Card>
        <CardContent className="flex flex-col gap-6">
          <div className="flex flex-col gap-2">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-10 w-64" />
          </div>
          <Skeleton className="h-72 w-full" />
        </CardContent>
      </Card>
      <div className="grid gap-3 max-sm:gap-2 xl:grid-cols-2">
        {[0, 1].map((card) => (
          <Card key={card}>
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
        ))}
      </div>
    </div>
  );
}
