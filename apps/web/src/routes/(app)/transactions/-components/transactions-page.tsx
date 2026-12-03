import { useHotkey } from "@tanstack/react-hotkeys";
import { getRouteApi, Link } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { MagnifyingGlassIcon, PlusIcon, TrayIcon, WarningIcon } from "@phosphor-icons/react";
import { useMemo, useRef } from "react";

import { ScrollRow } from "#/components/scroll-row.tsx";
import { FilterChip, FilterChipLabel, FilterChipRemove } from "#/components/filter-chip.tsx";
import { ConvertedAmount } from "#/components/money/converted-amount.tsx";
import { MonthPicker } from "#/components/month-picker.tsx";
import {
  Page,
  PageHeader,
  PageHeaderActions,
  PageHeaderControls,
  PageHeaderTitle,
  PageToolbar,
} from "#/components/page.tsx";
import { ShortcutKeys } from "#/components/shortcut-keys.tsx";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card } from "#/components/ui/card.tsx";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "#/components/ui/empty.tsx";
import { InputGroup, InputGroupAddon, InputGroupInput } from "#/components/ui/input-group.tsx";
import { Skeleton } from "#/components/ui/skeleton.tsx";
import { syncErrorMessage } from "#/features/sync-status/index.ts";
import { useLedger, type Ledger } from "#/hooks/use-ledger.ts";
import { formatMonthInText } from "#/lib/format-date.ts";
import { flowsOf } from "#/lib/ledger.ts";
import { localeAtom } from "#/lib/locale.ts";
import { currentMonth, monthRange, shiftMonth, type Month } from "#/lib/month.ts";
import { shortcuts, useShortcutCaps } from "#/lib/shortcuts.ts";
import { useSyncNow } from "#/shared/api/zenmoney/sync.ts";
import { useTransactions } from "#/shared/api/zenmoney/transactions.ts";
import { m } from "#/shared/i18n/messages.js";

import { groupByDay } from "../-lib/day-groups.ts";
import { matchesSearch } from "../-lib/search.ts";
import { EditorPane } from "./editor-pane.tsx";
import { TransactionList } from "./transaction-list.tsx";

const route = getRouteApi("/(app)/transactions/");

export function TransactionsPage() {
  const state = useLedger();
  const syncNow = useSyncNow();
  return (
    // the list scrolls inside its card, so the header and filters stay in place
    <Page scroll={false} className="flex-row">
      <div className="flex min-w-0 flex-1 flex-col gap-3 max-sm:gap-2">
        <Header />
        {state.status === "ready" ? (
          <Ledgered ledger={state.ledger} />
        ) : (
          <Card className="min-h-0 flex-1 px-3">
            {state.status === "error" ? (
              <Alert variant="destructive" className="mx-3 w-auto">
                <WarningIcon />
                <AlertTitle>{m.region_error_title()}</AlertTitle>
                <AlertDescription>{syncErrorMessage(state.error.code)}</AlertDescription>
                <AlertAction>
                  <Button variant="secondary" size="sm" onClick={() => syncNow.mutate()}>
                    {m.sync_retry()}
                  </Button>
                </AlertAction>
              </Alert>
            ) : (
              <ListSkeleton />
            )}
          </Card>
        )}
      </div>
      {state.status === "ready" && <EditorPane ledger={state.ledger} />}
    </Page>
  );
}

function Header() {
  const { q } = route.useSearch();
  const navigate = route.useNavigate();
  const caps = useShortcutCaps();
  const searchRef = useRef<HTMLInputElement>(null);
  const searchCaps = caps(shortcuts.search);

  useHotkey(shortcuts.search, () => searchRef.current?.focus());

  return (
    // a container, so the search can see how wide the header is (below)
    <PageHeader className="@container">
      <PageHeaderTitle>{m.nav_transactions()}</PageHeaderTitle>
      {/* On a phone the search takes a row of its own under the title and New. Wider, it grows
          into the room between them but never under 12rem; where the title, the search and New
          do not fit on one line (a narrow main zone, the editor open), the search takes a row of
          its own under them, so New stays beside the title. */}
      <PageHeaderControls className="sm:min-w-48 sm:flex-1 @max-lg:order-last @max-lg:basis-full">
        <search className="w-full sm:max-w-80 sm:min-w-48">
          <InputGroup className="w-full">
            <InputGroupAddon>
              <MagnifyingGlassIcon />
            </InputGroupAddon>
            <InputGroupInput
              ref={searchRef}
              type="search"
              aria-label={m.tx_search_label()}
              placeholder={m.tx_search_placeholder()}
              value={q ?? ""}
              onChange={(event) =>
                void navigate({
                  search: (prev) => ({ ...prev, q: event.target.value || undefined }),
                  replace: true,
                })
              }
              onKeyDown={(event) => {
                // Escape in the search clears it first, then leaves it
                if (event.key === "Escape" && q) {
                  event.preventDefault();
                  void navigate({ search: (prev) => ({ ...prev, q: undefined }), replace: true });
                } else if (event.key === "Escape") event.currentTarget.blur();
              }}
            />
            {searchCaps && (
              <InputGroupAddon align="inline-end">
                <ShortcutKeys keys={searchCaps} />
              </InputGroupAddon>
            )}
          </InputGroup>
        </search>
      </PageHeaderControls>
      <PageHeaderActions>
        <Button
          render={
            <Link
              to="/transactions"
              search={(prev) => ({ ...prev, open: "new", copy: undefined })}
            />
          }
          nativeButton={false}
        >
          <PlusIcon data-icon="inline-start" />
          {m.tx_new_short()}
          <ShortcutKeys keys={caps(shortcuts.newTransaction)} />
        </Button>
      </PageHeaderActions>
    </PageHeader>
  );
}

function Ledgered({ ledger }: { ledger: Ledger }) {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const locale = useSelector(localeAtom);
  const month = search.month ?? currentMonth();
  const range = month === "all" ? {} : monthRange(month);
  const all = useTransactions({ account: search.account, ...range }).data;

  const context = useMemo(
    () => ({
      currency: ledger.currency,
      rates: ledger.instruments,
      accountsById: ledger.accountsById,
    }),
    [ledger],
  );
  const shown = useMemo(
    () => (all ?? []).filter((t) => !search.q || matchesSearch(t, search.q, ledger)),
    [all, search.q, ledger],
  );
  const groups = useMemo(() => groupByDay(shown, context), [shown, context]);
  const flows = useMemo(() => flowsOf(shown, context), [shown, context]);
  const main = ledger.currencyOf(ledger.currency);
  const account = search.account ? ledger.accountsById.get(search.account) : undefined;

  const show = (next: Month) => void navigate({ search: (prev) => ({ ...prev, month: next }) });
  const moveMonth = (count: number) => {
    if (month !== "all") show(shiftMonth(month, count));
  };
  useHotkey(shortcuts.previousMonth, () => moveMonth(-1), { enabled: month !== "all" });
  useHotkey(shortcuts.nextMonth, () => moveMonth(1), { enabled: month !== "all" });

  return (
    <>
      {/* The filters on one line, then the month's totals on one line under them (a row of three
          on a phone). Neither wraps: a line that does not fit scrolls sideways, so a filter chip
          coming or going, or the editor opening beside the list, never moves the list. The month
          picker fills its row on a phone, beside a filter chip if one fits. */}
      <PageToolbar className="flex-col flex-nowrap items-stretch">
        <ScrollRow wrap={false}>
          {month === "all" ? (
            <Button
              variant="outline"
              className="max-sm:flex-1"
              onClick={() => void navigate({ search: (prev) => ({ ...prev, month: undefined }) })}
            >
              <PlusIcon data-icon="inline-start" />
              {m.tx_filter_month()}
            </Button>
          ) : (
            <MonthPicker
              month={month}
              onMonthChange={show}
              className="max-sm:flex-1"
              clearLabel={m.tx_filter_remove_month()}
              onClear={() => void navigate({ search: (prev) => ({ ...prev, month: "all" }) })}
            />
          )}
          {account && (
            <FilterChip>
              <FilterChipLabel>{account.title}</FilterChipLabel>
              <FilterChipRemove
                aria-label={m.tx_filter_remove_account({ account: account.title })}
                onClick={() =>
                  void navigate({ search: (prev) => ({ ...prev, account: undefined }) })
                }
              />
            </FilterChip>
          )}
        </ScrollRow>
        {/* three equal columns, label over figure, on a phone; one line from `sm` */}
        <ScrollRow wrap={false} className="max-sm:contents">
          <dl className="flex items-center gap-x-5 type-label font-normal text-muted-foreground max-sm:grid max-sm:w-full max-sm:grid-cols-3 max-sm:gap-x-3">
            <div className="flex min-w-0 items-center gap-1.5 max-sm:flex-col max-sm:items-start max-sm:gap-0">
              <dt>{m.tx_total_income()}</dt>
              <dd>
                <ConvertedAmount total={flows.income} currency={main} tone="income" size="label" />
              </dd>
            </div>
            <div className="flex min-w-0 items-center gap-1.5 max-sm:flex-col max-sm:items-start max-sm:gap-0">
              <dt>{m.tx_total_expenses()}</dt>
              <dd>
                <ConvertedAmount total={flows.expenses} currency={main} size="label" />
              </dd>
            </div>
            <div className="flex min-w-0 items-center gap-1.5 max-sm:flex-col max-sm:items-start max-sm:gap-0">
              <dt>{m.tx_total_transfers()}</dt>
              <dd>
                <ConvertedAmount
                  total={flows.transfers}
                  currency={main}
                  tone="transfer"
                  size="label"
                />
              </dd>
            </div>
          </dl>
        </ScrollRow>
      </PageToolbar>
      <Card className="min-h-0 flex-1 gap-0 py-0">
        {all === undefined ? (
          <div className="p-3">
            <ListSkeleton />
          </div>
        ) : groups.length === 0 ? (
          <Empty className="flex-1">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                {search.q ? <MagnifyingGlassIcon /> : <TrayIcon />}
              </EmptyMedia>
              <EmptyTitle>
                {search.q
                  ? m.tx_empty_search_title({ query: search.q })
                  : month === "all"
                    ? m.tx_empty_all_title()
                    : m.tx_empty_month_title({ month: formatMonthInText(month, locale) })}
              </EmptyTitle>
              <EmptyDescription>
                {search.q ? m.tx_empty_search_description() : m.tx_empty_description()}
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              {search.q ? (
                <Button
                  variant="secondary"
                  onClick={() => void navigate({ search: (prev) => ({ ...prev, q: undefined }) })}
                >
                  {m.tx_clear_search()}
                </Button>
              ) : (
                <Button
                  render={<Link to="/transactions" search={(prev) => ({ ...prev, open: "new" })} />}
                  nativeButton={false}
                >
                  <PlusIcon data-icon="inline-start" />
                  {m.transactions_new()}
                </Button>
              )}
            </EmptyContent>
          </Empty>
        ) : (
          <TransactionList groups={groups} ledger={ledger} />
        )}
      </Card>
    </>
  );
}

function ListSkeleton() {
  return (
    <div className="flex flex-col" aria-busy aria-label={m.status_loading()}>
      {[0, 1].map((group) => (
        <div key={group} className="flex flex-col">
          <div className="flex h-11 items-center px-3">
            <Skeleton className="h-4 w-36" />
          </div>
          {[0, 1, 2, 3].map((row) => (
            <div key={row} className="flex h-row items-center gap-4 px-3">
              <Skeleton className="size-chip rounded-full" />
              <div className="flex flex-1 flex-col gap-2">
                <Skeleton className="h-4 w-1/3" />
                <Skeleton className="h-3.5 w-1/4" />
              </div>
              <Skeleton className="h-4 w-20" />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
