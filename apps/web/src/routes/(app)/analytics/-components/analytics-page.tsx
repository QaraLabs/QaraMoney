import { WarningIcon } from "@phosphor-icons/react";
import { getRouteApi } from "@tanstack/react-router";

import { Page, PageHeader, PageHeaderControls, PageHeaderTitle } from "#/components/page.tsx";
import { SegmentedControl } from "#/components/segmented-control.tsx";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card, CardContent } from "#/components/ui/card.tsx";
import { Skeleton } from "#/components/ui/skeleton.tsx";
import { ToggleGroupItem } from "#/components/ui/toggle-group.tsx";
import { syncErrorMessage } from "#/features/sync-status/index.ts";
import { useLedger } from "#/hooks/use-ledger.ts";
import { useSyncNow } from "#/shared/api/zenmoney/sync.ts";
import { m } from "#/shared/i18n/messages.js";

import { TREND_RANGES } from "../-lib/trends.ts";
import { BreakdownTab } from "./breakdown-tab.tsx";
import { TrendsTab } from "./trends-tab.tsx";

// Analytics (DESIGN.md, Analytics): Breakdown, one month of expenses or income taken apart, and
// Trends, net worth, income against expenses and balances over months. The tab is in the URL.
// "Year in review" is not designed yet, so it has no tab.

export const ANALYTICS_TABS = ["breakdown", "trends"] as const;
export const BREAKDOWN_CHARTS = ["donut", "trend", "tiles", "bubbles"] as const;

const route = getRouteApi("/(app)/analytics/");

export function AnalyticsPage() {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const state = useLedger();
  const syncNow = useSyncNow();
  const tab = search.tab ?? "breakdown";
  const range = search.range ?? "1Y";
  // everything is valued in the main currency, which always has its instrument row
  const base = state.ledger?.instruments.get(state.ledger.currency);

  return (
    <Page>
      {/* On a phone the tab switch is a full-width row under the title, and Trends' range one
          more under it (DESIGN.md, Analytics). */}
      <PageHeader>
        <PageHeaderTitle>{m.nav_analytics()}</PageHeaderTitle>
        <PageHeaderControls>
          {tab === "trends" && (
            <SegmentedControl
              aria-label={m.analytics_range()}
              className="max-sm:order-last max-sm:w-full"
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
          )}
          <SegmentedControl
            aria-label={m.analytics_tab()}
            className="max-sm:w-full"
            values={ANALYTICS_TABS}
            value={tab}
            onValueChange={(next) =>
              void navigate({
                search: (prev) => ({ ...prev, tab: next === "breakdown" ? undefined : next }),
              })
            }
          >
            <ToggleGroupItem value="breakdown">{m.analytics_breakdown()}</ToggleGroupItem>
            <ToggleGroupItem value="trends">{m.analytics_trends()}</ToggleGroupItem>
          </SegmentedControl>
        </PageHeaderControls>
      </PageHeader>
      {base && state.status === "ready" ? (
        tab === "breakdown" ? (
          <BreakdownTab ledger={state.ledger} base={base} />
        ) : (
          <TrendsTab ledger={state.ledger} base={base} range={range} />
        )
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
        <AnalyticsSkeleton />
      )}
    </Page>
  );
}

export function AnalyticsSkeleton() {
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
