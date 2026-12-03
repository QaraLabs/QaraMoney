import { WarningIcon } from "@phosphor-icons/react";
import { useHotkey } from "@tanstack/react-hotkeys";
import { getRouteApi } from "@tanstack/react-router";

import { MonthPicker } from "#/components/month-picker.tsx";
import { Page, PageHeader, PageHeaderControls, PageHeaderTitle } from "#/components/page.tsx";
import { SegmentedControl } from "#/components/segmented-control.tsx";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card, CardContent } from "#/components/ui/card.tsx";
import { Skeleton } from "#/components/ui/skeleton.tsx";
import { ToggleGroupItem } from "#/components/ui/toggle-group.tsx";
import { syncErrorMessage } from "#/features/sync-status/index.ts";
import { useLedger } from "#/hooks/use-ledger.ts";
import { currentMonth, shiftMonth, type Month } from "#/lib/month.ts";
import { shortcuts } from "#/lib/shortcuts.ts";
import { useSyncNow } from "#/shared/api/zenmoney/sync.ts";
import { m } from "#/shared/i18n/messages.js";

import { BREAKDOWN_KINDS } from "../-lib/view.ts";
import { BreakdownContent } from "./breakdown-content.tsx";
import { ViewMenu } from "./view-menu.tsx";

// Breakdown (DESIGN.md, Breakdown): one month of expenses or income taken apart by category or
// payee. Trends over months are a page of their own.

const route = getRouteApi("/(app)/analytics/");

export function BreakdownPage() {
  const state = useLedger();
  const syncNow = useSyncNow();
  // everything is valued in the main currency, which always has its instrument row
  const base = state.ledger?.instruments.get(state.ledger.currency);

  return (
    <Page>
      <PageHeader>
        <PageHeaderTitle>{m.nav_breakdown()}</PageHeaderTitle>
        <BreakdownControls />
      </PageHeader>
      {base && state.status === "ready" ? (
        <BreakdownContent ledger={state.ledger} base={base} />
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
        <BreakdownSkeleton />
      )}
    </Page>
  );
}

// One row of switches (DESIGN.md, Components): the View menu, then expenses or income beside the
// month. From `sm` the menu follows the title and the switch and month stay together, so where
// the header is too narrow for all three they move to the next row as one; the menu comes before
// them, so a longer or shorter choice in it never moves them. On a phone the menu and the switch
// share the row under the title and the month takes the next, full width.
function BreakdownControls() {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const now = currentMonth();
  const month = search.month ?? now;
  const set = (patch: Partial<typeof search>) =>
    void navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true });
  const show = (next: Month) =>
    void navigate({ search: (prev) => ({ ...prev, month: next === now ? undefined : next }) });
  useHotkey(shortcuts.previousMonth, () => show(shiftMonth(month, -1)));
  useHotkey(shortcuts.nextMonth, () => show(shiftMonth(month, 1)));

  return (
    <PageHeaderControls className="sm:contents">
      <ViewMenu
        className="max-sm:min-w-0 max-sm:flex-1"
        chart={search.chart ?? "donut"}
        by={search.by ?? "category"}
        onChartChange={(chart) => set({ chart: chart === "donut" ? undefined : chart })}
        onGroupingChange={(by) => set({ by: by === "category" ? undefined : by })}
      />
      <div className="flex items-center gap-2 max-sm:contents">
        <SegmentedControl
          aria-label={m.analytics_kind()}
          values={BREAKDOWN_KINDS}
          value={search.kind ?? "expense"}
          onValueChange={(next) => set({ kind: next === "expense" ? undefined : next })}
        >
          <ToggleGroupItem value="expense">{m.overview_expenses()}</ToggleGroupItem>
          <ToggleGroupItem value="income">{m.overview_income()}</ToggleGroupItem>
        </SegmentedControl>
        <MonthPicker month={month} onMonthChange={show} className="max-sm:w-full" />
      </div>
    </PageHeaderControls>
  );
}

export function BreakdownSkeleton() {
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
