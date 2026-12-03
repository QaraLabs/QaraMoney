// The sync engine: an in-memory normalized copy of the ZenMoney data, collection -> key -> raw row (unknown fields
// kept, so rows can be sent back whole). Collections are replaced, never mutated, so references are stable and
// consumers compare them cheaply. The engine publishes what the app may see; it never hands out another client's
// service data, and refuses to write it.
//
// Not for the application: screens use the hooks of the entity modules, which read what the engine publishes into
// the QueryClient (see session.ts).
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

/** A published collection: rows by key (budget: `tag#date`) and the same rows as a list. Both immutable. */
export interface Collection<T> {
  readonly byId: ReadonlyMap<string, T>;
  readonly list: readonly T[];
}

export type Published = { [K in EntityName]?: Collection<Entities[K]> };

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
  /** Writes changed collections and the cursor; called only when no save is unanswered. */
  persist?: (changes: Snapshot) => Promise<void>;
  /** Receives every collection whose visible rows changed. */
  onPublish?: (published: Published) => void;
  onStatus?: (status: SyncStatus) => void;
  /** After a pull or push changed data, so other tabs can catch up. */
  onChanged?: () => void;
}

export interface Replica {
  /** Every row, including hidden service data. Engine and tests only. */
  get<K extends EntityName>(name: K): ReadonlyMap<string, Entities[K]>;
  list<K extends EntityName>(name: K): readonly Entities[K][];
  /** What the app may see: service reminders, their markers and their data account filtered out. */
  visible<K extends EntityName>(name: K): Collection<Entities[K]>;
  status(): SyncStatus;
  /** Pulls changes since the cursor (full sync when there is none). Concurrent calls share one run. */
  sync(): Promise<void>;
  /**
   * Stamps `changed` with now (or the local copy's + 1 if that is not older) and deletion `stamp` with now, applies
   * locally at once, then pushes (after any running sync) and applies the server's answer. Rows are whole objects.
   * On failure the local change is rolled back and the error rethrown. Rejects with ServiceDataWriteError, before
   * anything is applied, when the change touches another client's service data.
   */
  save(changes: DiffPayload): Promise<void>;
  /** Replaces everything with a cached snapshot and publishes it. */
  load(snapshot: Snapshot): void;
  /**
   * Loads a snapshot that is still being read (none: nothing to load) before any pull or push runs: those wait for
   * it, so a sync starts from its cursor. A failed read counts as none.
   */
  restore(snapshot: Promise<Snapshot | undefined>): Promise<void>;
  snapshot(): Snapshot;
  /** Starts persisting: writes every collection now, then keeps the storage up to date. */
  attachPersistence(persist: (changes: Snapshot) => Promise<void>): Promise<void>;
  /** Stops publishing and persisting. Work in flight finishes without touching the app or the storage. */
  dispose(): void;
}

type Row = Readonly<Record<string, unknown>>;

/** One collection. Rows are replaced as a whole map per batch, so a changed collection gets a new reference. */
class Table<T extends Row> {
  rows: ReadonlyMap<string, T> = new Map();
  private draft: Map<string, T> | null = null;
  private listCache: readonly T[] | null = null;
  /** Pre-save copy of each row an unanswered save touched (undefined = the row did not exist), per save. */
  private readonly befores = new Map<object, Map<string, T | undefined>>();
  private visibleCache: { rows: object; ids: ServiceIds | null; value: Collection<T> } | null =
    null;

  constructor(
    readonly name: EntityName,
    /** Rows of another client's service data, for the collections that can hold them. */
    private readonly hide?: (row: T, ids: ServiceIds) => boolean,
  ) {}

  /** Rows the app may see, as the same object until the rows or the hidden ids change. */
  visible(ids: ServiceIds): Collection<T> {
    const hide = this.hide && ids.reminders.size > 0 ? this.hide : undefined;
    const depends = hide ? ids : null;
    const cached = this.visibleCache;
    if (cached?.rows === this.rows && cached.ids === depends) return cached.value;
    let value: Collection<T>;
    if (hide) {
      const byId = new Map([...this.rows].filter(([, row]) => !hide(row, ids)));
      value = { byId, list: [...byId.values()] };
    } else value = { byId: this.rows, list: this.list() };
    this.visibleCache = { rows: this.rows, ids: depends, value };
    return value;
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

  remember(save: object, keys: readonly string[]): void {
    if (keys.length === 0) return;
    this.befores.set(save, new Map(keys.map((key) => [key, this.current().get(key)])));
  }

  before(save: object, key: string): T | undefined {
    return this.befores.get(save)?.get(key);
  }

  /** A server answer brought this copy (undefined = a tombstone): it is what unanswered saves of the row roll back to. */
  serverCopy(key: string, row: T | undefined): void {
    for (const copies of this.befores.values()) if (copies.has(key)) copies.set(key, row);
  }

  /**
   * Puts rows back as they were before `save` (or as a pull meanwhile brought them). Other unanswered saves of the
   * same rows would themselves roll back to that copy, not to the rejected one.
   */
  restore(save: object, keys: readonly string[]): void {
    const copies = this.befores.get(save);
    if (!copies) return;
    for (const key of keys) {
      if (!copies.has(key)) continue;
      const old = copies.get(key);
      if (old) this.writable().set(key, old);
      else this.remove(key);
      for (const [other, otherCopies] of this.befores) {
        if (other !== save && otherCopies.has(key)) otherCopies.set(key, old);
      }
    }
  }

  forget(save: object): void {
    this.befores.delete(save);
  }
}

type Tables = { [K in EntityName]: Table<Entities[K]> };
/** A payload seen through one generic key, so reads and writes of `payload[key]` keep the row type of `K`. */
type Slice<K extends PayloadKey> = { [P in K]?: Entities[P][] };
type ReadonlySlice<K extends PayloadKey> = { readonly [P in K]?: readonly Entities[P][] };
type ListSlice<K extends EntityName> = { [P in K]?: readonly Entities[P][] };
type PublishedSlice<K extends EntityName> = { [P in K]?: Collection<Entities[P]> };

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
    user: new Table("user"),
    account: new Table<Account>("account", isHiddenAccount),
    tag: new Table("tag"),
    merchant: new Table("merchant"),
    budget: new Table("budget"),
    reminder: new Table<Reminder>("reminder", isHiddenReminder),
    reminderMarker: new Table<ReminderMarker>("reminderMarker", isHiddenMarker),
    transaction: new Table("transaction"),
  };
  let cursor = 0;
  let status: SyncStatus = IDLE_STATUS;
  let persist = options.persist;
  let disposed = false;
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

  function publish(names: ReadonlySet<EntityName>): void {
    if (disposed || names.size === 0 || !options.onPublish) return;
    const out: Published = {};
    // the hidden set depends on reminders and accounts, so a change there can change what the other two show
    const all = SERVICE_SENSITIVE.some((name) => names.has(name))
      ? new Set([...names, ...SERVICE_SENSITIVE])
      : names;
    const ids = serviceIdsNow();
    for (const name of all) publishOne(out, name, ids);
    options.onPublish(out);
  }

  function publishOne<K extends EntityName>(
    out: PublishedSlice<K>,
    name: K,
    ids: ServiceIds,
  ): void {
    out[name] = tables[name].visible(ids);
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

  // Saves applied locally but not yet answered by the server. A pull that lands meanwhile may carry older copies of
  // those rows, so they are re-applied on top of every server answer until their own push is answered; the server
  // copy it brings becomes the rollback copy (Table.serverCopy).
  const pending = new Set<DiffPayload>();

  function snapshotOf(names: Iterable<EntityName>): Snapshot {
    const collections: ListSlice<EntityName> = {};
    for (const name of names) listInto(collections, name);
    return { cursor, collections };
  }

  function listInto<K extends EntityName>(out: ListSlice<K>, name: K): void {
    out[name] = tables[name].list();
  }

  async function persistChanges(): Promise<void> {
    // not while saves are unanswered: the cache would keep edits the server may never get (tab closed mid-push)
    if (!persist || disposed || pending.size > 0 || unpersisted.size === 0) return;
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

  function serverCopies<K extends EntityName>(res: ReadonlySlice<K>, name: K): void {
    const table: Table<Entities[K]> = tables[name];
    for (const row of res[name] ?? []) table.serverCopy(table.key(row), row);
  }

  async function received(res: DiffResponse, changedLocally: boolean): Promise<void> {
    const changed = apply(res);
    if (pending.size > 0) {
      for (const name of ENTITY_NAMES) serverCopies(res, name);
      for (const d of res.deletion ?? []) {
        if (isEntityName(d.object)) tables[d.object].serverCopy(d.id, undefined);
      }
      for (const p of pending) for (const name of apply(p)) changed.add(name);
    }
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
      const local = table.current().get(table.key(row))?.changed;
      return { ...row, changed: Math.max(now, typeof local === "number" ? local + 1 : 0) };
    });
  }

  function keysOf<K extends EntityName>(payload: Slice<K>, name: K): RowRef[] {
    const table: Table<Entities[K]> = tables[name];
    return (payload[name] ?? []).map((row) => ({ object: name, key: table.key(row) }));
  }

  function rememberBefores(save: DiffPayload, refs: readonly RowRef[]): void {
    for (const name of ENTITY_NAMES) {
      tables[name].remember(
        save,
        refs.filter((r) => r.object === name).map((r) => r.key),
      );
    }
  }

  /** Rolls back rows of a finished save and re-applies the saves still waiting on top. */
  function restore(save: DiffPayload, refs: readonly RowRef[]): Set<EntityName> {
    for (const name of ENTITY_NAMES) {
      tables[name].restore(
        save,
        refs.filter((r) => r.object === name).map((r) => r.key),
      );
    }
    const changed = new Set<EntityName>();
    for (const name of ENTITY_NAMES) if (tables[name].commit()) changed.add(name);
    for (const name of changed) unpersisted.add(name);
    for (const later of pending) for (const name of apply(later)) changed.add(name);
    return changed;
  }

  function finish(save: DiffPayload): void {
    for (const name of ENTITY_NAMES) tables[name].forget(save);
  }

  const replica: Replica = {
    get: (name) => tables[name].rows,
    list: (name) => tables[name].list(),
    visible: (name) => tables[name].visible(serviceIdsNow()),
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
    save(changes) {
      try {
        assertNoServiceWrite(changes, serviceIdsNow(), tables.reminderMarker.rows);
      } catch (error) {
        return Promise.reject(error);
      }
      const now = Math.floor(Date.now() / 1000);
      const stamped: DiffPayload = {};
      for (const name of ENTITY_NAMES) stamp(stamped, changes, name, now);
      if (changes.deletion) stamped.deletion = changes.deletion.map((d) => ({ ...d, stamp: now }));

      // a category deletion also drops its budgets locally (see apply), so they roll back with it
      const budgetsOf = (tag: string): RowRef[] =>
        [...tables.budget.current()]
          .filter(([, b]) => b.tag === tag)
          .map(([key]) => ({ object: "budget", key }));
      const refs: RowRef[] = [
        ...ENTITY_NAMES.flatMap((name) => keysOf(stamped, name)),
        ...(stamped.deletion ?? []).flatMap((d): RowRef[] =>
          isEntityName(d.object)
            ? [{ object: d.object, key: d.id }, ...(d.object === "tag" ? budgetsOf(d.id) : [])]
            : [],
        ),
      ];
      rememberBefores(stamped, refs);
      // optimistic: visible at once, even while a sync is in flight; the push itself waits its turn
      const applied = apply(stamped);
      pending.add(stamped);
      publish(applied);

      return enqueue(async () => {
        setStatus({ syncing: true });
        let res: DiffResponse;
        let partial: PartialPushError | undefined;
        try {
          res = await source.push(stamped, readFrom());
        } catch (error) {
          pending.delete(stamped);
          if (!(error instanceof PartialPushError)) {
            const changed = restore(stamped, refs);
            finish(stamped);
            publish(changed);
            setStatus({ syncing: false, error: toSyncError(error) });
            throw error;
          }
          // a split push failed midway: the chunks already accepted stay, only the unsent rows roll back
          partial = error;
          res = error.response;
        }
        pending.delete(stamped);
        // The server echoes rows it accepted (verified on a test account); a row it dropped silently (stale `changed`,
        // reused deleted id) is missing from the echo, so put back what we had before.
        const dropped: RowRef[] = [];
        for (const name of ENTITY_NAMES) dropped.push(...missingFromEcho(stamped, res, name));
        const unsent = new Set((partial?.unsent.deletion ?? []).map((d) => `${d.object}\0${d.id}`));
        for (const ref of refs) {
          const tagOfBudget =
            ref.object === "budget" ? tables.budget.before(stamped, ref.key)?.tag : undefined;
          if (
            unsent.has(`${ref.object}\0${ref.key}`) ||
            (tagOfBudget != null && unsent.has(`tag\0${tagOfBudget}`))
          ) {
            dropped.push(ref);
          }
        }
        const restored = dropped.length > 0 ? restore(stamped, dropped) : new Set<EntityName>();
        finish(stamped);
        publish(restored);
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
