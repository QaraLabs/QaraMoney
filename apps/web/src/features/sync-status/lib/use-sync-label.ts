import { useSelector } from "@tanstack/react-store";
import { useEffect, useState } from "react";

import { formatAgo } from "#/lib/format-date.ts";
import { localeAtom } from "#/lib/locale.ts";
import { useSyncStatus } from "#/shared/api/zenmoney/sync.ts";
import { m } from "#/shared/i18n/messages.js";

import { syncErrorMessage } from "./sync-error-message.ts";

/** The sync state in words ("Synced 3 minutes ago"), kept current as time passes. */
export function useSyncLabel() {
  const status = useSyncStatus();
  const locale = useSelector(localeAtom);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const label = status.syncing
    ? m.sync_syncing()
    : status.error
      ? syncErrorMessage(status.error.code)
      : status.lastSync === null
        ? m.sync_never()
        : m.sync_done({ ago: formatAgo(status.lastSync, locale, Math.max(now, status.lastSync)) });
  return { status, label };
}
