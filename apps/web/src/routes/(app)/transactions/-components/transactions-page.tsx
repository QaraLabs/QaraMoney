import { useHotkey } from "@tanstack/react-hotkeys";
import { getRouteApi } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  InboxIcon,
  PlusIcon,
  SearchIcon,
  SearchXIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { useMemo, useRef } from "react";

import { FilterChip, FilterChipLabel, FilterChipRemove } from "#/components/filter-chip.tsx";
import { ConvertedAmount } from "#/components/money/converted-amount.tsx";
import { PageHeader, PageHeaderActions, PageHeaderTitle } from "#/components/page-header.tsx";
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
import { Tooltip } from "#/components/ui/tooltip.tsx";
import { syncErrorMessage } from "#/features/sync-status/index.ts";
import { useLedger, type Ledger } from "#/hooks/use-ledger.ts";
import { formatMonth, formatMonthInText } from "#/lib/format-date.ts";
import { KeyCaps } from "#/lib/key-cap.tsx";
import { flowsOf } from "#/lib/ledger.ts";
import { localeAtom } from "#/lib/locale.ts";
import { currentMonth, monthRange, shiftMonth } from "#/lib/month.ts";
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
    <div className="flex min-h-0 flex-1 gap-2">
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <Header />
        {state.status === "ready" ? (
          <Ledgered ledger={state.ledger} />
        ) : (
          <Card size="sm" className="min-h-0 flex-1 px-1">
            {state.status === "error" ? (
              <Alert variant="destructive" className="mx-3 w-auto">
                <TriangleAlertIcon />
                <AlertTitle>{m.region_error_title()}</AlertTitle>
                <AlertDescription>{syncErrorMessage(state.error.code)}</AlertDescription>
                <AlertAction>
                  <Button variant="secondary" size="compact" onClick={() => syncNow.mutate()}>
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
    </div>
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
    <PageHeader className="pr-0">
      <PageHeaderTitle>{m.nav_transactions()}</PageHeaderTitle>
      <PageHeaderActions className="max-sm:w-full">
        <search className="max-sm:flex-1">
          <InputGroup className="w-full sm:w-80">
            <InputGroupAddon>
              <SearchIcon />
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
                <KeyCaps keys={searchCaps} aria-hidden />
              </InputGroupAddon>
            )}
          </InputGroup>
        </search>
        <Button
          leadingIcon={PlusIcon}
          shortcut={caps(shortcuts.newTransaction)}
          onClick={() =>
            void navigate({ search: (prev) => ({ ...prev, open: "new", copy: undefined }) })
          }
        >
          {m.tx_new_short()}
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

  const moveMonth = (count: number) => {
    if (month === "all") return;
    void navigate({ search: (prev) => ({ ...prev, month: shiftMonth(month, count) }) });
  };
  useHotkey(shortcuts.previousMonth, () => moveMonth(-1), { enabled: month !== "all" });
  useHotkey(shortcuts.nextMonth, () => moveMonth(1), { enabled: month !== "all" });
  const caps = useShortcutCaps();

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          {month === "all" ? (
            <Button
              variant="tertiary"
              size="compact"
              leadingIcon={PlusIcon}
              onClick={() => void navigate({ search: (prev) => ({ ...prev, month: undefined }) })}
            >
              {m.tx_filter_month()}
            </Button>
          ) : (
            <FilterChip className="pl-0">
              <Tooltip content={m.ui_previous_month()} shortcut={caps(shortcuts.previousMonth)}>
                <Button
                  variant="ghost"
                  size="icon-compact"
                  aria-label={m.ui_previous_month()}
                  onClick={() => moveMonth(-1)}
                >
                  <ChevronLeftIcon />
                </Button>
              </Tooltip>
              <FilterChipLabel className="tabular-nums">
                {formatMonth(month, locale)}
              </FilterChipLabel>
              <Tooltip content={m.ui_next_month()} shortcut={caps(shortcuts.nextMonth)}>
                <Button
                  variant="ghost"
                  size="icon-compact"
                  aria-label={m.ui_next_month()}
                  onClick={() => moveMonth(1)}
                >
                  <ChevronRightIcon />
                </Button>
              </Tooltip>
              <FilterChipRemove
                aria-label={m.tx_filter_remove_month()}
                onClick={() => void navigate({ search: (prev) => ({ ...prev, month: "all" }) })}
              />
            </FilterChip>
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
        </div>
        <dl className="flex flex-wrap items-center gap-x-4 gap-y-1 type-label font-normal text-muted-foreground">
          <div className="flex items-center gap-1.5">
            <dt>{m.tx_total_income()}</dt>
            <dd>
              <ConvertedAmount total={flows.income} currency={main} tone="income" size="label" />
            </dd>
          </div>
          <div className="flex items-center gap-1.5">
            <dt>{m.tx_total_expenses()}</dt>
            <dd>
              <ConvertedAmount total={flows.expenses} currency={main} size="label" />
            </dd>
          </div>
          <div className="flex items-center gap-1.5">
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
      </div>
      <Card className="min-h-0 flex-1 gap-0 py-0">
        {all === undefined ? (
          <div className="px-1 py-1">
            <ListSkeleton />
          </div>
        ) : groups.length === 0 ? (
          <Empty className="flex-1">
            <EmptyHeader>
              <EmptyMedia variant="icon">{search.q ? <SearchXIcon /> : <InboxIcon />}</EmptyMedia>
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
                  size="compact"
                  onClick={() => void navigate({ search: (prev) => ({ ...prev, q: undefined }) })}
                >
                  {m.tx_clear_search()}
                </Button>
              ) : (
                <Button
                  size="compact"
                  leadingIcon={PlusIcon}
                  onClick={() => void navigate({ search: (prev) => ({ ...prev, open: "new" }) })}
                >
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
          <div className="flex h-9 items-center px-3">
            <Skeleton className="h-3 w-32" />
          </div>
          {[0, 1, 2, 3].map((row) => (
            <div key={row} className="flex h-row items-center gap-3 px-3">
              <Skeleton className="size-7 rounded-full" />
              <div className="flex flex-1 flex-col gap-1.5">
                <Skeleton className="h-3.5 w-1/3" />
                <Skeleton className="h-3 w-1/4" />
              </div>
              <Skeleton className="h-3.5 w-20" />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
