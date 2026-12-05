import { useHotkey } from "@tanstack/react-hotkeys";
import { getRouteApi, Link } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import {
  ChartBarIcon,
  MagnifyingGlassIcon,
  PlusIcon,
  TrayIcon,
  WarningIcon,
  XIcon,
} from "@phosphor-icons/react";
import { useMemo, useState } from "react";

import { ScrollRow } from "#/components/scroll-row.tsx";
import { FilterChip, FilterChipLabel, FilterChipRemove } from "#/components/filter-chip.tsx";
import { MonthPicker } from "#/components/month-picker.tsx";
import {
  Page,
  PageHeader,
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
import { Skeleton } from "#/components/ui/skeleton.tsx";
import { Toggle } from "#/components/ui/toggle.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { syncErrorMessage } from "#/features/sync-status/index.ts";
import { TransactionSearch } from "#/features/transaction-search/index.ts";
import { useLedger, type Ledger } from "#/hooks/use-ledger.ts";
import { useMediaQuery } from "#/hooks/use-media-query.ts";
import { transactionsView } from "#/lib/device-preferences.ts";
import { formatMonthInText } from "#/lib/format-date.ts";
import { groupByDay } from "#/lib/day-groups.ts";
import { localeAtom } from "#/lib/locale.ts";
import { currentMonth, monthRange, shiftMonth, type Month } from "#/lib/month.ts";
import { monthStepOptions, shortcuts, useShortcutCaps } from "#/lib/shortcuts.ts";
import { matchesQuery, parseQuery } from "#/lib/transaction-query.ts";
import { useSyncNow } from "#/shared/api/zenmoney/sync.ts";
import { useTransactions, type Transaction } from "#/shared/api/zenmoney/transactions.ts";
import { useMonthStartDay } from "#/shared/api/zenmoney/user.ts";
import { m } from "#/shared/i18n/messages.js";

import { EditorPane } from "./editor-pane.tsx";
import { tickRows } from "../-lib/selection.ts";
import { BulkEditDialog } from "./bulk-edit-dialog.tsx";
import { MergeDialog } from "./merge-dialog.tsx";
import { EntryPane } from "./entry-pane.tsx";
import { SummaryPane } from "./summary-pane.tsx";
import { TransactionList } from "./transaction-list.tsx";
import { ColumnsMenu, TransactionTable } from "./transaction-table.tsx";

const route = getRouteApi("/(app)/transactions/");

export function TransactionsPage() {
  const state = useLedger();
  const syncNow = useSyncNow();
  return (
    // the list scrolls inside its card, so the header and filters stay in place
    <Page scroll={false} className="flex-row">
      {state.status === "ready" ? (
        <Ledgered ledger={state.ledger} />
      ) : (
        <div className="flex min-w-0 flex-1 flex-col gap-3 max-sm:gap-2">
          <Header />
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
        </div>
      )}
    </Page>
  );
}

function Header() {
  const { month: chosen } = route.useSearch();
  const navigate = route.useNavigate();
  const month = chosen ?? currentMonth(useMonthStartDay());

  return (
    <PageHeader>
      <PageHeaderTitle>{m.nav_transactions()}</PageHeaderTitle>
      {/* the month sits where every screen keeps its period; on a phone it takes its own row */}
      <PageHeaderControls>
        {month === "all" ? (
          <Button
            variant="outline"
            className="max-sm:w-full"
            onClick={() => void navigate({ search: (prev) => ({ ...prev, month: undefined }) })}
          >
            <PlusIcon data-icon="inline-start" />
            {m.tx_filter_month()}
          </Button>
        ) : (
          <MonthPicker
            month={month}
            onMonthChange={(next) =>
              void navigate({ search: (prev) => ({ ...prev, month: next }) })
            }
            className="max-sm:w-full"
            clearLabel={m.tx_filter_remove_month()}
            onClear={() => void navigate({ search: (prev) => ({ ...prev, month: "all" }) })}
          />
        )}
      </PageHeaderControls>
    </PageHeader>
  );
}

/** The Summary pane's switch, beside New: pressed while the pane is open. */
function SummaryToggle() {
  const { summary } = route.useSearch();
  const navigate = route.useNavigate();
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Toggle
            variant="outline"
            size="icon"
            pressed={summary === true}
            onPressedChange={(pressed) =>
              void navigate({
                // the summary takes the pane, so it closes an open transaction
                search: (prev) => ({
                  ...prev,
                  summary: pressed || undefined,
                  open: pressed ? undefined : prev.open,
                  copy: pressed ? undefined : prev.copy,
                }),
              })
            }
            aria-label={m.tx_summary()}
            className="shrink-0"
          />
        }
      >
        <ChartBarIcon />
      </TooltipTrigger>
      <TooltipContent>{m.tx_summary()}</TooltipContent>
    </Tooltip>
  );
}

/**
 * New transaction, a link so it opens in a new tab too; it ends the search's row. Not on a phone,
 * where the shell floats it over every screen.
 */
function NewTransaction() {
  const caps = useShortcutCaps();
  return (
    <Button
      render={
        <Link to="/transactions" search={(prev) => ({ ...prev, open: "new", copy: undefined })} />
      }
      nativeButton={false}
      className="shrink-0 max-sm:hidden"
    >
      <PlusIcon data-icon="inline-start" />
      {m.tx_new_short()}
      <ShortcutKeys keys={caps(shortcuts.newTransaction)} />
    </Button>
  );
}

function Ledgered({ ledger }: { ledger: Ledger }) {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const locale = useSelector(localeAtom);
  const startDay = ledger.user.monthStartDay;
  const month = search.month ?? currentMonth(startDay);
  const range = month === "all" ? {} : monthRange(month, startDay);
  const all = useTransactions({ account: search.account, ...range }).data;

  const context = useMemo(
    () => ({
      currency: ledger.currency,
      rates: ledger.instruments,
      accountsById: ledger.accountsById,
    }),
    [ledger],
  );
  const query = useMemo(() => parseQuery(search.q ?? ""), [search.q]);
  const shown = useMemo(
    () => (all ?? []).filter((t) => matchesQuery(t, query, ledger)),
    [all, query, ledger],
  );
  const groups = useMemo(() => groupByDay(shown, context), [shown, context]);
  const account = search.account ? ledger.accountsById.get(search.account) : undefined;
  // The advanced view (Settings, Experiments) needs the room for its form, its columns and a pane;
  // below that it is the standard list.
  const view = useSelector(transactionsView.atom);
  const wide = useMediaQuery("(min-width: 1280px)");
  const advanced = view === "advanced" && wide;

  const show = (next: Month) => void navigate({ search: (prev) => ({ ...prev, month: next }) });
  const moveMonth = (count: number) => {
    if (month !== "all") show(shiftMonth(month, count));
  };
  useHotkey(shortcuts.previousMonth, () => moveMonth(-1), {
    ...monthStepOptions,
    enabled: month !== "all",
  });
  useHotkey(shortcuts.nextMonth, () => moveMonth(1), {
    ...monthStepOptions,
    enabled: month !== "all",
  });

  // Ticked rows, for merging. Only the shown ones count, in list order, so a row that a search or
  // another month hides is never merged unseen.
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const selected = useMemo(() => shown.filter((t) => ticked.has(t.id)), [shown, ticked]);
  const selection = useMemo(() => new Set(selected.map((t) => t.id)), [selected]);
  // the row last ticked or unticked, where a Shift range starts
  const [anchor, setAnchor] = useState<string | undefined>(undefined);
  const toggle = (id: string, range: boolean) => {
    setTicked(
      tickRows(
        selection,
        shown.map((t) => t.id),
        anchor,
        id,
        range,
      ),
    );
    setAnchor(id);
  };
  const clearSelection = () => {
    setTicked(new Set());
    setAnchor(undefined);
  };
  // the open transaction's Esc closes it first
  useHotkey(shortcuts.close, clearSelection, { enabled: selection.size > 0 && !search.open });
  // the rows as Merge was pressed, so the dialog keeps them while it closes
  const [merging, setMerging] = useState<readonly Transaction[]>([]);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);

  return (
    <>
      <div className="flex min-w-0 flex-1 flex-col gap-3 max-sm:gap-2">
        <Header />
        {/* The search, the filter chips, Summary and New on one line that does not wrap: a line
            that does not fit scrolls sideways, so a filter chip coming or going, or a pane opening
            beside the list, never moves the list. */}
        <PageToolbar className="flex-col flex-nowrap items-stretch">
          {selection.size > 0 ? (
            // the selection's own row stands in for the search's while rows are ticked
            <div className="flex items-center gap-2">
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      variant="quiet"
                      size="icon"
                      aria-label={m.tx_clear_selection()}
                      onClick={clearSelection}
                    />
                  }
                >
                  <XIcon />
                </TooltipTrigger>
                <TooltipContent>{m.tx_clear_selection()}</TooltipContent>
              </Tooltip>
              <span className="type-body text-foreground" aria-live="polite">
                {m.tx_selected_count({ count: selection.size })}
              </span>
              <Button
                variant="secondary"
                className="ml-auto"
                onClick={() => {
                  setMerging(selected);
                  setEditOpen(true);
                }}
              >
                {m.bulk_action()}
              </Button>
              <Button
                disabled={selected.length < 2}
                onClick={() => {
                  setMerging(selected);
                  setMergeOpen(true);
                }}
              >
                {m.merge_action()}
              </Button>
            </div>
          ) : (
            <ScrollRow wrap={false}>
              <TransactionSearch
                value={search.q ?? ""}
                onChange={(q) =>
                  void navigate({
                    search: (prev) => ({ ...prev, q: q || undefined }),
                    replace: true,
                  })
                }
                ledger={ledger}
                className="min-w-32 flex-1 sm:max-w-96"
              />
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
              <div className="ml-auto flex shrink-0 items-center gap-2">
                {advanced && <ColumnsMenu />}
                <SummaryToggle />
                {/* the advanced view's form is always beside the list */}
                {!advanced && <NewTransaction />}
              </div>
            </ScrollRow>
          )}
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
                    render={
                      <Link to="/transactions" search={(prev) => ({ ...prev, open: "new" })} />
                    }
                    nativeButton={false}
                  >
                    <PlusIcon data-icon="inline-start" />
                    {m.transactions_new()}
                  </Button>
                )}
              </EmptyContent>
            </Empty>
          ) : advanced ? (
            <TransactionTable groups={groups} ledger={ledger} />
          ) : (
            <TransactionList
              groups={groups}
              ledger={ledger}
              selection={selection}
              onToggle={toggle}
            />
          )}
        </Card>
      </div>
      <BulkEditDialog
        ledger={ledger}
        transactions={merging}
        open={editOpen}
        onOpenChange={setEditOpen}
        onSaved={clearSelection}
      />
      <MergeDialog
        ledger={ledger}
        transactions={merging}
        open={mergeOpen}
        onOpenChange={setMergeOpen}
        onMerged={(kept, deleted) => {
          clearSelection();
          // an open transaction that was merged away opens as the merged one
          if (search.open && deleted.includes(search.open)) {
            void navigate({ search: (prev) => ({ ...prev, open: kept }), replace: true });
          }
        }}
      />
      {search.open && !advanced ? (
        <EditorPane ledger={ledger} />
      ) : (
        search.summary &&
        all !== undefined && <SummaryPane transactions={shown} ledger={ledger} context={context} />
      )}
      {/* the advanced view's form takes the editor's place, on the right */}
      {advanced && <EntryPane ledger={ledger} />}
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
