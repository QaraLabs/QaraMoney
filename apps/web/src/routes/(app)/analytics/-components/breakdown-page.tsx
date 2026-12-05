import { WarningIcon } from "@phosphor-icons/react";
import { useHotkey } from "@tanstack/react-hotkeys";
import { getRouteApi } from "@tanstack/react-router";

import { CompareSelect } from "#/components/compare-select.tsx";
import { KindSwitch } from "#/components/kind-switch.tsx";
import { MonthPicker } from "#/components/month-picker.tsx";
import { Page, PageHeader, PageHeaderControls, PageHeaderTitle } from "#/components/page.tsx";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card, CardContent } from "#/components/ui/card.tsx";
import { syncErrorMessage } from "#/features/sync-status/index.ts";
import { useLedger } from "#/hooks/use-ledger.ts";
import { currentMonth, shiftMonth, type Month } from "#/lib/month.ts";
import { shortcuts } from "#/lib/shortcuts.ts";
import { useSyncNow } from "#/shared/api/zenmoney/sync.ts";
import { m } from "#/shared/i18n/messages.js";

import { BreakdownContent } from "./breakdown-content.tsx";
import { BreakdownSkeleton } from "./breakdown-layout.tsx";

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

// The page's controls (DESIGN.md, Breakdown): only what changes the whole page, expenses or income
// and what the month is compared with beside the month. The View menu changes only the chart, so it sits in the chart's card. On a
// phone they take the row under the title, the month the next one, both full width.
function BreakdownControls() {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const now = currentMonth();
  const month = search.month ?? now;
  const show = (next: Month) =>
    void navigate({ search: (prev) => ({ ...prev, month: next === now ? undefined : next }) });
  useHotkey(shortcuts.previousMonth, () => show(shiftMonth(month, -1)));
  useHotkey(shortcuts.nextMonth, () => show(shiftMonth(month, 1)));

  return (
    <PageHeaderControls>
      <KindSwitch
        kind={search.kind ?? "expense"}
        onKindChange={(next) =>
          void navigate({
            search: (prev) => ({ ...prev, kind: next === "expense" ? undefined : next }),
            replace: true,
          })
        }
        className="max-sm:w-full"
      />
      <CompareSelect
        base={search.compare ?? "previous"}
        onBaseChange={(next) =>
          void navigate({
            search: (prev) => ({ ...prev, compare: next === "previous" ? undefined : next }),
            replace: true,
          })
        }
        className="max-sm:w-full"
      />
      <MonthPicker month={month} onMonthChange={show} className="max-sm:w-full" />
    </PageHeaderControls>
  );
}
