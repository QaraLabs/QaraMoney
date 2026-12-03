import { WarningIcon } from "@phosphor-icons/react";

import { Page, PageHeader, PageHeaderTitle } from "#/components/page.tsx";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card, CardContent } from "#/components/ui/card.tsx";
import { Skeleton } from "#/components/ui/skeleton.tsx";
import { syncErrorMessage } from "#/features/sync-status/index.ts";
import { useLedger } from "#/hooks/use-ledger.ts";
import { useSyncNow } from "#/shared/api/zenmoney/sync.ts";
import { m } from "#/shared/i18n/messages.js";

import { BreakdownContent } from "./breakdown-content.tsx";

// Breakdown (DESIGN.md, Breakdown): one month of expenses or income taken apart by category or
// payee. Trends over months are a page of their own.

export function BreakdownPage() {
  const state = useLedger();
  const syncNow = useSyncNow();
  // everything is valued in the main currency, which always has its instrument row
  const base = state.ledger?.instruments.get(state.ledger.currency);

  return (
    <Page>
      <PageHeader>
        <PageHeaderTitle>{m.nav_breakdown()}</PageHeaderTitle>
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
