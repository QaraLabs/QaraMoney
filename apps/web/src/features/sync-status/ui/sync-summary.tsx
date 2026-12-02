import { RefreshCwIcon } from "lucide-react";

import { Button } from "#/components/ui/button.tsx";
import { useSyncNow } from "#/shared/api/zenmoney/sync.ts";
import { m } from "#/shared/i18n/messages.js";

import { useSyncLabel } from "../lib/use-sync-label.ts";

// The sync state as a line of text with "Sync now", for Settings.
export function SyncSummary() {
  const { status, label } = useSyncLabel();
  const syncNow = useSyncNow();
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p role="status" className={status.error ? "text-negative" : "text-muted-foreground"}>
        {label}
      </p>
      <Button
        variant="secondary"
        size="compact"
        leadingIcon={RefreshCwIcon}
        loading={status.syncing}
        onClick={() => syncNow.mutate()}
      >
        {status.error ? m.sync_retry() : m.sync_now()}
      </Button>
    </div>
  );
}
