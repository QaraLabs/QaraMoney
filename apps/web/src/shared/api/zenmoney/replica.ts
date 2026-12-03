// The sync engine: a normalized copy of the ZenMoney data as the server last confirmed it, collection -> key -> raw
// row (unknown fields kept, so rows can be sent back whole), and one TanStack DB collection per entity that the app
// reads with live queries. The engine feeds each DB collection the rows the app may see; it never hands out another
// client's service data, and refuses to write it.
//
// A save is a DB transaction: its rows show at once as optimistic state over the confirmed rows, the push runs as the
// transaction's mutation function, and the server's answer lands as confirmed rows when the push settles. A failed or
// partly refused push drops the optimistic state, leaving whatever the server confirmed. While a save is unanswered,
// DB holds the rows a pull brings for its collections and shows them when the save settles, so an older pulled copy
// never flashes over the edit.
//
// Not for the application: screens use the hooks of the entity modules (see session.ts for how they reach the
// collections).
import {
  createCollection,
  createTransaction,
  type Collection,
  type SyncConfig,
} from "@tanstack/react-db";

import { entityKey, InvalidResponseError, PartialPushError, ZenMoneyError } from "./client";
import {
  ENTITY_NAMES,
  isEntityName,
  type Account,
  type DiffPayload,
  type Reminder,
  type ReminderMarker,
  type DiffResponse,
  type Entities,
  type EntityName,
  type PayloadKey,
} from "./schema";
import {
  assertNoServiceWrite,
  isHiddenAccount,
  isHiddenMarker,
  isHiddenReminder,
  serviceIds,
  type ServiceIds,
} from "./service";
import type { SyncSource } from "./source";

/** The live collections the app reads, one per entity, keyed as ZenMoney keys them (budget: `tag#date`). */
export type Collections = { readonly [K in EntityName]: Collection<Entities[K], string> };

export type SyncErrorCode =
  /** Fetch failed or timed out: offline, DNS, CORS, timeout. */
  | "network"
  /** HTTP 401/403: the token is wrong, expired or revoked. */
  | "unauthorized"
  /** HTTP 429 after the retries. */
  | "rate-limited"
  /** HTTP 5xx after the retries. */
  | "server"
  /** Another HTTP 4xx, e.g. a validation error on a pushed row. */
  | "bad-request"
  /** HTTP 200 with a body that is not a diff. */
  | "invalid-response"
  /** A split push stopped midway; the accepted part stays. */
  | "partial"
  /** The server answered but silently dropped some pushed rows. */
  | "not-accepted"
  | "unknown";

/** A sync failure the UI can translate by `code`. `message` is for developers, not for display. */
export interface SyncError {
  readonly code: SyncErrorCode;
  readonly message: string;
}

export interface SyncStatus {
  readonly syncing: boolean;
  /** ms since epoch of the last successful sync or save. */
  readonly lastSync: number | null;
  readonly error: SyncError | null;
}

export const IDLE_STATUS: SyncStatus = { syncing: false, lastSync: null, error: null };

/** Collections and the cursor they are complete up to. A persisted write carries only the collections that changed. */
export interface Snapshot {
  readonly cursor: number;
  readonly collections: { readonly [K in EntityName]?: readonly Entities[K][] };
}

/** The server answered a push but did not keep these rows (stale `changed`, a reused deleted id, ...). */
export class NotAcceptedError extends Error {
  readonly rows: readonly { readonly object: EntityName; readonly key: string }[];
  constructor(rows: readonly { readonly object: EntityName; readonly key: string }[]) {
    super(
      `ZenMoney did not accept ${rows.length} change(s): ${rows.map((r) => `${r.object} ${r.key}`).join(", ")}`,
    );
    this.name = "NotAcceptedError";
    this.rows = rows;
  }
}

export function toSyncError(error: unknown): SyncError {
  const message = error instanceof Error ? error.message : String(error);
  const code = ((): SyncErrorCode => {
    if (error instanceof PartialPushError) return "partial";
    if (error instanceof NotAcceptedError) return "not-accepted";
    if (error instanceof InvalidResponseError) return "invalid-response";
    if (error instanceof ZenMoneyError) {
      if (error.status === 401 || error.status === 403) return "unauthorized";
      if (error.status === 429) return "rate-limited";
      return error.status >= 500 ? "server" : "bad-request";
    }
    if (error instanceof TypeError) return "network";
    if (
      error instanceof DOMException &&
      (error.name === "TimeoutError" || error.name === "AbortError")
    ) {
      return "network";
    }
    return "unknown";
  })();
  return { code, message };
}

export interface ReplicaOptions {
  /** Writes changed collections and the cursor. */
  persist?: (changes: Snapshot) => Promise<void>;
  onStatus?: (status: SyncStatus) => void;
  /** After a pull or push changed data, so other tabs can catch up. */
  onChanged?: () => void;
}

export interface Replica {
  /** What the app reads. Each one is ready once the cache or the first sync has filled the replica. */
  readonly collections: Collections;
  /** Every confirmed row, including hidden service data. Engine and tests only. */
  get<K extends EntityName>(name: K): ReadonlyMap<string, Entities[K]>;
  list<K extends EntityName>(name: K): readonly Entities[K][];
  status(): SyncStatus;
  /** Pulls changes since the cursor (full sync when there is none). Concurrent calls share one run. */
  sync(): Promise<void>;
  /**
   * Stamps `changed` with now (or the shown copy's + 1 if that is not older) and deletion `stamp` with now, shows the
   * change at once, then pushes (after any running sync) and applies the server's answer. Rows are whole objects; DB's
   * virtual `$` fields on rows read from a live query are dropped. On failure the change stops showing and the error
   * is rethrown. Rejects with ServiceDataWriteError, before anything shows, when the change touches another client's
   * service data.
   */
  save(changes: DiffPayload): Promise<void>;
  /** Replaces everything with a cached snapshot and shows it. */
  load(snapshot: Snapshot): void;
  /**
   * Loads a snapshot that is still being read (none: nothing to load) before any pull or push runs: those wait for
   * it, so a sync starts from its cursor. A failed read counts as none.
   */
  restore(snapshot: Promise<Snapshot | undefined>): Promise<void>;
  snapshot(): Snapshot;
  /** Starts persisting: writes every collection now, then keeps the storage up to date. */
  attachPersistence(persist: (changes: Snapshot) => Promise<void>): Promise<void>;
  /**
   * Stops persisting and empties the collections. Work in flight finishes without touching the app or the storage.
   */
  dispose(): void;
}

type Row = Readonly<Record<string, unknown>>;
type Feed<T extends Row> = Parameters<SyncConfig<T, string>["sync"]>[0];

/**
 * DB marks rows read from a collection with virtual `$` fields (`$key`, `$origin`, ...). They are not data, and no
 * ZenMoney field starts with `$`, so they are dropped before a row is stamped, pushed or stored.
 */
function withoutVirtual<T extends Row>(row: T): T {
  const copy = { ...row };
  for (const key of Object.keys(copy)) if (key.startsWith("$")) Reflect.deleteProperty(copy, key);
  return copy;
}

/**
 * One collection: the confirmed rows, and the DB collection that shows the visible ones. Rows are replaced as a whole
 * map per batch, so a changed collection gets a new reference and an unchanged row keeps its own.
 */
class Table<T extends Row> {
  rows: ReadonlyMap<string, T> = new Map();
  private draft: Map<string, T> | null = null;
  private listCache: readonly T[] | null = null;
  private visibleCache: {
    rows: object;
    ids: ServiceIds | null;
    value: ReadonlyMap<string, T>;
  } | null = null;
  readonly collection: Collection<T, string>;
  /** The visible rows last shown; null until the replica first has data. */
  private shown: ReadonlyMap<string, T> | null = null;
  /** The running sync of the DB collection, and the rows it has been given. */
  private feed: { readonly feed: Feed<T>; written: ReadonlyMap<string, T> } | null = null;
  /** With `serverOrder`: each key's place in the order ZenMoney first sent it. */
  private readonly places = new Map<string, number>();
  private readonly hide?: (row: T, ids: ServiceIds) => boolean;
  private readonly serverOrder: boolean;

  constructor(
    readonly name: EntityName,
    options: {
      /** Rows of another client's service data, for the collections that can hold them. */
      hide?: (row: T, ids: ServiceIds) => boolean;
      /** DB orders a collection by key; this keeps ZenMoney's order instead, for the collections where it means something. */
      serverOrder?: boolean;
    } = {},
  ) {
    this.hide = options.hide;
    this.serverOrder = options.serverOrder ?? false;
    const place = (row: T) => this.places.get(this.key(row)) ?? 0;
    this.collection = createCollection<T, string>({
      getKey: (row) => this.key(row),
      ...(this.serverOrder ? { compare: (a: T, b: T) => place(a) - place(b) } : {}),
      startSync: true,
      // the replica owns the lifetime: the rows go when it is disposed, not when no screen reads them
      gcTime: 0,
      sync: {
        rowUpdateMode: "full",
        sync: (feed) => {
          const current = { feed, written: new Map<string, T>() };
          this.feed = current;
          // a restarted sync starts empty: give it everything shown so far
          if (this.shown) this.write(this.shown);
          return () => {
            if (this.feed === current) this.feed = null;
          };
        },
      },
    });
  }

  /** Rows the app may see, as the same map until the rows or the hidden ids change. */
  visible(ids: ServiceIds): ReadonlyMap<string, T> {
    const hide = this.hide && ids.reminders.size > 0 ? this.hide : undefined;
    const depends = hide ? ids : null;
    const cached = this.visibleCache;
    if (cached?.rows === this.rows && cached.ids === depends) return cached.value;
    const value = hide ? new Map([...this.rows].filter(([, row]) => !hide(row, ids))) : this.rows;
    this.visibleCache = { rows: this.rows, ids: depends, value };
    return value;
  }

  /** Hands the visible rows to the DB collection, which is ready from the first call. */
  show(ids: ServiceIds): void {
    this.shown = this.visible(ids);
    this.write(this.shown);
  }

  /** Writes the difference from what the collection holds, by reference, as one sync transaction. */
  private write(next: ReadonlyMap<string, T>): void {
    const current = this.feed;
    if (!current) return;
    const { feed, written } = current;
    if (next !== written) {
      feed.begin();
      for (const [key, row] of next) {
        const old = written.get(key);
        if (old === undefined) feed.write({ type: "insert", value: row });
        else if (old !== row) feed.write({ type: "update", value: row });
      }
      for (const key of written.keys()) if (!next.has(key)) feed.write({ type: "delete", key });
      // accepted at once and always applied; while a save is unanswered it shows when that save settles
      void feed.commit();
      current.written = next;
    }
    // a second call does nothing
    feed.markReady();
  }

  /**
   * Drops every row from memory. The screens that still read the collection at this moment (signing out runs before React
   * lets go of them) are cleaned up with it, and a sync started later stays empty.
   */
  close(): void {
    this.shown = null;
    void this.collection.cleanup({ dependents: true });
  }

  /** Inside a save's transaction: shows `row` as saved. Rows are whole, so every field is assigned. */
  put(row: T): void {
    const key = this.key(row);
    if (this.collection.has(key)) {
      this.collection.update(key, (draft) => {
        Object.assign(draft, row);
      });
    } else this.collection.insert(row);
  }

  /** Inside a save's transaction: hides the row, when shown. */
  drop(key: string): void {
    if (this.collection.has(key)) this.collection.delete(key);
  }

  /** The `changed` a save must beat: of the shown copy (which may be an unanswered save) or the confirmed one. */
  changedOf(key: string): number | undefined {
    const shown = this.collection.get(key)?.changed;
    const confirmed = this.rows.get(key)?.changed;
    const values = [shown, confirmed].filter((v): v is number => typeof v === "number");
    return values.length > 0 ? Math.max(...values) : undefined;
  }

  key(row: T): string {
    return entityKey(this.name, row);
  }

  current(): ReadonlyMap<string, T> {
    return this.draft ?? this.rows;
  }

  private writable(): Map<string, T> {
    this.draft ??= new Map(this.rows);
    return this.draft;
  }

  upsert(rows: readonly T[]): void {
    for (const row of rows) {
      const key = this.key(row);
      const old = this.current().get(key);
      if (old && JSON.stringify(old) === JSON.stringify(row)) continue;
      this.writable().set(key, row);
    }
  }

  remove(key: string): void {
    if (this.current().has(key)) this.writable().delete(key);
  }

  /** Ends a batch. True when rows changed. */
  commit(): boolean {
    if (!this.draft) return false;
    // a place is given once and kept, so the collection's sort order never changes under a row it holds
    if (this.serverOrder) {
      for (const key of this.draft.keys()) {
        if (!this.places.has(key)) this.places.set(key, this.places.size);
      }
    }
    this.rows = this.draft;
    this.draft = null;
    this.listCache = null;
    return true;
  }

  list(): readonly T[] {
    this.listCache ??= [...this.rows.values()];
    return this.listCache;
  }

  clear(): void {
    this.draft = new Map();
  }
}

type Tables = { [K in EntityName]: Table<Entities[K]> };
/** A payload seen through one generic key, so reads and writes of `payload[key]` keep the row type of `K`. */
type Slice<K extends PayloadKey> = { [P in K]?: Entities[P][] };
type ReadonlySlice<K extends PayloadKey> = { readonly [P in K]?: readonly Entities[P][] };
type ListSlice<K extends EntityName> = { [P in K]?: readonly Entities[P][] };

interface RowRef {
  readonly object: EntityName;
  readonly key: string;
}

/** Across tabs too: one tab pulls or pushes at a time, the others wait their turn (no Web Locks: this tab only). */
const exclusive = <T>(job: () => Promise<T>): Promise<T> =>
  typeof navigator !== "undefined" && navigator.locks
    ? navigator.locks.request("qaramoney-sync", job)
    : job();

const SERVICE_SENSITIVE: readonly EntityName[] = ["account", "reminder", "reminderMarker"];

export function createReplica(source: SyncSource, options: ReplicaOptions = {}): Replica {
  const tables: Tables = {
    instrument: new Table("instrument"),
    country: new Table("country"),
    company: new Table("company"),
    // the signed-in user comes first; family members, if any, follow
    user: new Table("user", { serverOrder: true }),
    account: new Table<Account>("account", { hide: isHiddenAccount }),
    tag: new Table("tag"),
    merchant: new Table("merchant"),
    budget: new Table("budget"),
    reminder: new Table<Reminder>("reminder", { hide: isHiddenReminder }),
    reminderMarker: new Table<ReminderMarker>("reminderMarker", { hide: isHiddenMarker }),
    transaction: new Table("transaction"),
  };
  const collections: Collections = {
    instrument: tables.instrument.collection,
    country: tables.country.collection,
    company: tables.company.collection,
    user: tables.user.collection,
    account: tables.account.collection,
    tag: tables.tag.collection,
    merchant: tables.merchant.collection,
    budget: tables.budget.collection,
    reminder: tables.reminder.collection,
    reminderMarker: tables.reminderMarker.collection,
    transaction: tables.transaction.collection,
  };
  let cursor = 0;
  let status: SyncStatus = IDLE_STATUS;
  let persist = options.persist;
  let disposed = false;
  /** Until the cache or the first sync filled the replica, nothing is shown and the collections are not ready. */
  let filled = false;
  /** Changed since the last successful persist. */
  const unpersisted = new Set<EntityName>();
  let hidden: { reminders: object; accounts: object; ids: ServiceIds } | null = null;

  const setStatus = (patch: Partial<SyncStatus>) => {
    status = { ...status, ...patch };
    if (!disposed) options.onStatus?.(status);
  };

  function serviceIdsNow(): ServiceIds {
    const reminders = tables.reminder.rows;
    const accounts = tables.account.rows;
    if (hidden?.reminders !== reminders || hidden.accounts !== accounts) {
      hidden = { reminders, accounts, ids: serviceIds(reminders.values(), accounts.values()) };
    }
    return hidden.ids;
  }

  /** Shows the collections that changed; the first time, all of them, which makes them ready. */
  function publish(names: ReadonlySet<EntityName>): void {
    if (disposed) return;
    let shown: Iterable<EntityName> = names;
    if (!filled) shown = ENTITY_NAMES;
    // the hidden set depends on reminders and accounts, so a change there can change what the other two show
    else if (SERVICE_SENSITIVE.some((name) => names.has(name))) {
      shown = new Set([...names, ...SERVICE_SENSITIVE]);
    }
    filled = true;
    const ids = serviceIdsNow();
    for (const name of shown) tables[name].show(ids);
  }

  /** Upserts rows and removes tombstones. Returns the names of the collections that changed. */
  function apply(diff: ReadonlySlice<PayloadKey>): Set<EntityName> {
    for (const name of ENTITY_NAMES) upsertFrom(diff, name);
    for (const d of diff.deletion ?? []) {
      if (!isEntityName(d.object)) continue;
      tables[d.object].remove(d.id);
      // a deleted category's budgets are dead; ZenMoney only drops them on a later full sync
      if (d.object === "tag") {
        for (const [key, b] of tables.budget.current())
          if (b.tag === d.id) tables.budget.remove(key);
      }
    }
    const changed = new Set<EntityName>();
    for (const name of ENTITY_NAMES) if (tables[name].commit()) changed.add(name);
    for (const name of changed) unpersisted.add(name);
    return changed;
  }

  function upsertFrom<K extends EntityName>(diff: ReadonlySlice<K>, name: K): void {
    const rows = diff[name];
    if (rows) tables[name].upsert(rows);
  }

  // Network work is serialized so a push never interleaves with a pull and the cursor moves in order.
  let queue: Promise<unknown> = Promise.resolve();
  const enqueue = <T>(job: () => Promise<T>): Promise<T> => {
    const run = queue.then(() => exclusive(job));
    queue = run.catch(() => {});
    return run;
  };
  // The read boundary is exclusive and same-second writes can be missed, so re-read one second.
  const readFrom = () => (cursor > 0 ? cursor - 1 : 0);

  function snapshotOf(names: Iterable<EntityName>): Snapshot {
    const out: ListSlice<EntityName> = {};
    for (const name of names) listInto(out, name);
    return { cursor, collections: out };
  }

  function listInto<K extends EntityName>(out: ListSlice<K>, name: K): void {
    out[name] = tables[name].list();
  }

  // The tables hold only what the server confirmed, so they can be written at any time: an unanswered save is never
  // in the cache.
  async function persistChanges(): Promise<void> {
    if (!persist || disposed || unpersisted.size === 0) return;
    const names = [...unpersisted];
    unpersisted.clear();
    try {
      await persist(snapshotOf(names));
    } catch (error) {
      for (const name of names) unpersisted.add(name);
      // the data is still in memory and on the server; the next change retries the write
      console.error("cache write failed", error);
    }
  }

  async function received(res: DiffResponse, changedLocally: boolean): Promise<void> {
    const changed = apply(res);
    cursor = res.serverTimestamp;
    publish(changed);
    setStatus({ syncing: false, lastSync: Date.now(), error: null });
    if ((changed.size > 0 || changedLocally) && !disposed) options.onChanged?.();
    await persistChanges();
  }

  let running: Promise<void> | null = null;

  function stamp<K extends EntityName>(out: Slice<K>, changes: Slice<K>, name: K, now: number) {
    const rows = changes[name];
    if (!rows) return;
    const table: Table<Entities[K]> = tables[name];
    // the server drops a write whose `changed` is not newer than its own (same second, or its clock ahead of ours)
    out[name] = rows.map((row) => {
      const local = table.changedOf(table.key(row));
      return {
        ...withoutVirtual(row),
        changed: Math.max(now, local === undefined ? 0 : local + 1),
      };
    });
  }

  function putAll<K extends EntityName>(payload: Slice<K>, name: K): void {
    const table: Table<Entities[K]> = tables[name];
    for (const row of payload[name] ?? []) table.put(row);
  }

  /** Shows a stamped save; called inside its transaction. */
  function showSave(stamped: DiffPayload): void {
    for (const name of ENTITY_NAMES) putAll(stamped, name);
    for (const d of stamped.deletion ?? []) {
      if (!isEntityName(d.object)) continue;
      tables[d.object].drop(d.id);
      // a category deletion also drops its budgets (see apply)
      if (d.object === "tag") {
        for (const [key, b] of tables.budget.collection.entries())
          if (b.tag === d.id) tables.budget.drop(key);
      }
    }
  }

  /** Pushes a stamped save in its turn and applies the answer. Throws when any of it did not land. */
  function push(stamped: DiffPayload): Promise<void> {
    return enqueue(async () => {
      setStatus({ syncing: true });
      let res: DiffResponse;
      let partial: PartialPushError | undefined;
      try {
        res = await source.push(stamped, readFrom());
      } catch (error) {
        if (!(error instanceof PartialPushError)) {
          setStatus({ syncing: false, error: toSyncError(error) });
          throw error;
        }
        // a split push failed midway: the chunks already accepted are applied, the rest stops showing
        partial = error;
        res = error.response;
      }
      // The server echoes rows it accepted (verified on a test account); a row it dropped silently (stale `changed`,
      // reused deleted id) is missing from the echo.
      const dropped: RowRef[] = [];
      for (const name of ENTITY_NAMES) dropped.push(...missingFromEcho(stamped, res, name));
      await received(res, true);
      if (partial) {
        setStatus({ error: toSyncError(partial) });
        throw partial;
      }
      if (dropped.length > 0) {
        const error = new NotAcceptedError(dropped);
        setStatus({ error: toSyncError(error) });
        throw error;
      }
    });
  }

  const replica: Replica = {
    collections,
    get: (name) => tables[name].rows,
    list: (name) => tables[name].list(),
    status: () => status,
    sync() {
      running ??= enqueue(async () => {
        setStatus({ syncing: true });
        try {
          await received(await source.pull(readFrom()), false);
        } catch (error) {
          setStatus({ syncing: false, error: toSyncError(error) });
          throw error;
        }
      }).finally(() => {
        running = null;
      });
      return running;
    },
    async save(changes) {
      assertNoServiceWrite(changes, serviceIdsNow(), tables.reminderMarker.rows);
      const now = Math.floor(Date.now() / 1000);
      const stamped: DiffPayload = {};
      for (const name of ENTITY_NAMES) stamp(stamped, changes, name, now);
      if (changes.deletion) stamped.deletion = changes.deletion.map((d) => ({ ...d, stamp: now }));

      // The transaction's optimistic state is the save as shown; DB drops it when the push settles, by then replaced
      // by the server's answer, or by the confirmed rows when the push failed.
      const transaction = createTransaction({ autoCommit: false, mutationFn: () => push(stamped) });
      transaction.mutate(() => showSave(stamped));
      // With nothing to show (a deletion of rows the app never saw), DB completes the transaction without its
      // mutation function, so the push runs on its own.
      const empty = transaction.mutations.length === 0;
      await transaction.commit();
      if (empty) await push(stamped);
    },
    load(snapshot) {
      for (const name of ENTITY_NAMES) tables[name].clear();
      apply(snapshot.collections);
      unpersisted.clear();
      cursor = snapshot.cursor;
      publish(new Set(ENTITY_NAMES));
    },
    restore(pending) {
      const run = queue.then(async () => {
        const snapshot = await pending.catch(() => undefined);
        if (snapshot && !disposed) replica.load(snapshot);
      });
      queue = run.catch(() => {});
      return run;
    },
    snapshot: () => snapshotOf(ENTITY_NAMES),
    attachPersistence(next) {
      return enqueue(async () => {
        persist = disposed ? undefined : next;
        for (const name of ENTITY_NAMES) unpersisted.add(name);
        await persistChanges();
      });
    },
    dispose() {
      disposed = true;
      persist = undefined;
      for (const name of ENTITY_NAMES) tables[name].close();
    },
  };

  function missingFromEcho<K extends EntityName>(
    stamped: Slice<K>,
    res: Slice<K>,
    name: K,
  ): RowRef[] {
    const table: Table<Entities[K]> = tables[name];
    const sent = stamped[name];
    if (!sent) return [];
    const echoed = new Set((res[name] ?? []).map((row) => table.key(row)));
    return sent
      .map((row) => table.key(row))
      .filter((key) => !echoed.has(key))
      .map((key) => ({ object: name, key }));
  }

  return replica;
}

/** Deletion row for `save`; the engine stamps it. The id can never be reused afterwards. */
export const deletionRow = (
  object: EntityName,
  id: string,
  user: number,
): Entities["deletion"] => ({
  id,
  object,
  user,
  stamp: 0,
});

// ---- auto-sync ----

/** What auto-sync needs from the page; injected in tests. */
export interface AutoSyncEnv {
  visible(): boolean;
  /** Calls `wake` when the window gains focus or the page becomes visible. Returns the unsubscribe. */
  onWake(wake: () => void): () => void;
  /** Calls `tick` every `ms`. Returns the stop. */
  every(ms: number, tick: () => void): () => void;
}

export function browserAutoSyncEnv(): AutoSyncEnv {
  return {
    visible: () => document.visibilityState === "visible",
    onWake(wake) {
      window.addEventListener("focus", wake);
      document.addEventListener("visibilitychange", wake);
      return () => {
        window.removeEventListener("focus", wake);
        document.removeEventListener("visibilitychange", wake);
      };
    },
    every(ms, tick) {
      const timer = window.setInterval(tick, ms);
      return () => window.clearInterval(timer);
    },
  };
}

export const AUTO_SYNC_MS = 60_000;

/** Syncs on window focus or when the page is shown, and every `intervalMs` while it is visible. Returns the stop. */
export function startAutoSync(
  sync: () => Promise<void>,
  env: AutoSyncEnv,
  intervalMs = AUTO_SYNC_MS,
): () => void {
  const tick = () => {
    // the error is in the sync status; concurrent calls share one run
    if (env.visible()) sync().catch(() => {});
  };
  const stopWake = env.onWake(tick);
  const stopTimer = env.every(intervalMs, tick);
  return () => {
    stopWake();
    stopTimer();
  };
}
