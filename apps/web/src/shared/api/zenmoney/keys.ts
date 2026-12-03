// Query keys and options for what the session keeps beside the collections: the sync status and receipts. Everything
// under `zenmoneyKeys.all` is dropped on lock with one filter. The sync status is only ever set by the engine
// (`setQueryData`), so it never fetches.
import { queryOptions, skipToken } from "@tanstack/react-query";

import type { SyncStatus } from "./replica";

export const zenmoneyKeys = {
  all: ["zenmoney"] as const,
  syncStatus: () => ["zenmoney", "sync-status"] as const,
};

export const sessionKeys = {
  state: () => ["session", "state"] as const,
  stayUnlocked: () => ["session", "stay-unlocked"] as const,
};

export const syncStatusQuery = () =>
  queryOptions<SyncStatus>({
    queryKey: zenmoneyKeys.syncStatus(),
    queryFn: skipToken,
    staleTime: Infinity,
    gcTime: Infinity,
  });
