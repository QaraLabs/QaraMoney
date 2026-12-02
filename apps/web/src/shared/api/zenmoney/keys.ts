// Query keys and options. Everything the replica publishes lives under `zenmoneyKeys.all`, so locking can drop it
// with one filter. The data is only ever set by the engine (`setQueryData`), so these queries never fetch.
import { queryOptions, skipToken } from "@tanstack/react-query";

import type { Collection, SyncStatus } from "./replica";
import type { Entities, EntityName } from "./schema";

export const zenmoneyKeys = {
  all: ["zenmoney"] as const,
  collection: (name: EntityName) => ["zenmoney", "collection", name] as const,
  syncStatus: () => ["zenmoney", "sync-status"] as const,
};

export const sessionKeys = {
  state: () => ["session", "state"] as const,
  stayUnlocked: () => ["session", "stay-unlocked"] as const,
};

/**
 * One collection as published by the engine. Never stale and never collected: it changes only when the engine
 * publishes, and is removed on lock. No structural sharing: collections are replaced whole, so references already
 * tell what changed.
 */
export const collectionQuery = <K extends EntityName>(name: K) =>
  queryOptions<Collection<Entities[K]>>({
    queryKey: zenmoneyKeys.collection(name),
    queryFn: skipToken,
    staleTime: Infinity,
    gcTime: Infinity,
    structuralSharing: false,
  });

export const syncStatusQuery = () =>
  queryOptions<SyncStatus>({
    queryKey: zenmoneyKeys.syncStatus(),
    queryFn: skipToken,
    staleTime: Infinity,
    gcTime: Infinity,
  });
