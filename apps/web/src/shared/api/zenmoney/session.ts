// Session lifecycle: no vault, locked, unlocked, or demo. The engine lives outside React, one per QueryClient, and
// publishes the replica into that QueryClient; the entity modules read it from there with `useQuery`.
//
// Wiring (for the app shell):
// - Nothing to register. The controller is created lazily for the QueryClient the hooks find through
//   `useQueryClient()`, i.e. the one `src/router.tsx` already provides through `setupRouterSsrQueryIntegration`.
//   Non-hook code (route `beforeLoad`) reaches the same controller with `ensureSessionState(context.queryClient)`.
// - Routes that render finance data must not render on the server: set `ssr: false` on them (or on their layout).
//   The vault is in IndexedDB, so the session state is only known in the browser; on the server `useSession()` stays
//   'loading'.
// - Gate routes on `useSession()` / `ensureSessionState()`: 'empty' -> connect screen (token + passphrase, or "try
//   the demo" calling `useStartDemo()`), 'locked' -> unlock screen, 'unlocked' or 'demo' -> the app.
// - Demo mode: `useStartDemo().mutate()` loads the synthetic dataset in memory. Nothing is stored; locking ends it.
// - Auto-sync (start, focus, visibility, every 60 s while visible) and cross-tab catch-up start with the session and
//   stop on lock. Nothing to mount.
import {
  notifyManager,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
  type UseQueryResult,
} from "@tanstack/react-query";
import { z } from "zod";

import { ZenMoneyError } from "./client";
import { collectionQuery, sessionKeys, syncStatusQuery, zenmoneyKeys } from "./keys";
import {
  browserAutoSyncEnv,
  createReplica,
  startAutoSync,
  type AutoSyncEnv,
  type Collection,
  type Published,
  type Replica,
  type ReplicaOptions,
} from "./replica";
import { ENTITY_NAMES, type Entities, type EntityName } from "./schema";
import { fixtureSource, zenmoneySource, type DataSource } from "./source";
import { forgetVault, indexedDbStorage, Vault, type VaultStorage } from "./vault";

export type SessionState = "loading" | "empty" | "locked" | "unlocked" | "demo";
type KnownState = Exclude<SessionState, "loading">;

/** ZenMoney refused the token (HTTP 401/403). Nothing was stored. */
export class InvalidTokenError extends Error {
  constructor(cause: unknown) {
    super("ZenMoney did not accept the token", { cause });
    this.name = "InvalidTokenError";
  }
}

/** Data was read or written while no session is open. */
export class NoSessionError extends Error {
  constructor() {
    super("No open session");
    this.name = "NoSessionError";
  }
}

/** The session was locked or replaced while this operation ran; its result was discarded. */
export class SessionChangedError extends Error {
  constructor() {
    super("The session changed while the operation ran");
    this.name = "SessionChangedError";
  }
}

export interface SessionDeps {
  storage: VaultStorage;
  source: (token: string) => DataSource;
  demoSource: () => DataSource;
  /** Tabs tell each other about syncs and vault changes. Null: this tab only. */
  channel: (() => BroadcastChannel) | null;
  /** Null: no auto-sync (tests, server). */
  autoSync: AutoSyncEnv | null;
  /** PBKDF2 iterations for new vaults; lowered only in tests. */
  iterations?: number;
}

const messageSchema = z.discriminatedUnion("type", [
  /** Another tab pulled or pushed changes: catch up with a cheap incremental sync. */
  z.object({ type: z.literal("synced") }),
  /** Another tab created, re-keyed or deleted the vault: any key this tab holds is stale. */
  z.object({ type: z.literal("vault-changed") }),
]);
type Message = z.infer<typeof messageSchema>;

interface Active {
  readonly mode: "unlocked" | "demo";
  readonly replica: Replica;
  readonly vault: Vault | null;
  readonly stop: () => void;
}

export class Session {
  private active: Active | null = null;
  /** Bumped on every transition; an operation that started under another generation must not activate. */
  private generation = 0;
  private readonly channel: BroadcastChannel | null;
  readonly stateQuery;

  constructor(
    private readonly queryClient: QueryClient,
    private readonly deps: SessionDeps,
  ) {
    queryClient.setQueryDefaults(zenmoneyKeys.all, {
      staleTime: Infinity,
      gcTime: Infinity,
      structuralSharing: false,
    });
    this.stateQuery = queryOptions({
      queryKey: sessionKeys.state(),
      queryFn: (): Promise<KnownState> => this.probe(),
      staleTime: Infinity,
      gcTime: Infinity,
      retry: false,
    });
    this.channel = deps.channel?.() ?? null;
    this.channel?.addEventListener("message", (event) => {
      const parsed = messageSchema.safeParse(event.data);
      if (parsed.success) void this.receive(parsed.data);
    });
  }

  /** The state without the network: what is open, else whether this device has a vault. */
  async probe(): Promise<KnownState> {
    if (this.active) return this.active.mode;
    return (await Vault.exists(this.deps.storage)) ? "locked" : "empty";
  }

  /** The open replica. Throws NoSessionError when locked. */
  replica(): Replica {
    if (!this.active) throw new NoSessionError();
    return this.active.replica;
  }

  /** Validates the token with a first full sync, then stores it sealed under `passphrase`, with the replica. */
  async connect({ token, passphrase }: { token: string; passphrase: string }): Promise<void> {
    const generation = await this.close();
    const replica = createReplica(this.deps.source(token), this.publishing());
    try {
      await replica.sync();
    } catch (error) {
      replica.dispose();
      await this.clearData();
      if (error instanceof ZenMoneyError && (error.status === 401 || error.status === 403)) {
        throw new InvalidTokenError(error);
      }
      throw error;
    }
    this.assertCurrent(generation, replica);
    const vault = await Vault.create(
      this.deps.storage,
      token,
      passphrase,
      this.deps.iterations === undefined ? {} : { iterations: this.deps.iterations },
    );
    this.post({ type: "vault-changed" });
    this.assertCurrent(generation, replica);
    await replica.attachPersistence((changes) => vault.writeCache(changes));
    this.assertCurrent(generation, replica);
    this.activate("unlocked", replica, vault, false);
  }

  /** Opens the token and the cached replica, publishes the cache at once, and syncs in the background. */
  async unlock(passphrase: string): Promise<void> {
    const generation = await this.close();
    const { vault, token } = await Vault.unlock(this.deps.storage, passphrase);
    const snapshot = await vault.loadCache();
    if (generation !== this.generation) throw new SessionChangedError();
    const replica = createReplica(this.deps.source(token), {
      ...this.publishing(),
      persist: (changes) => vault.writeCache(changes),
    });
    if (snapshot) replica.load(snapshot);
    this.activate("unlocked", replica, vault, true);
  }

  /** The synthetic dataset, in memory only. */
  async startDemo(): Promise<void> {
    const generation = await this.close();
    const replica = createReplica(this.deps.demoSource(), this.publishing());
    await replica.sync();
    this.assertCurrent(generation, replica);
    this.activate("demo", replica, null, false);
  }

  /** Drops the decrypted replica and the key from memory. The vault stays on the device. */
  async lock(): Promise<void> {
    await this.close();
    this.setState(await this.probe());
  }

  async changePassphrase({ current, next }: { current: string; next: string }): Promise<void> {
    const vault = this.active?.vault;
    if (!vault) throw new NoSessionError();
    await vault.changePassphrase(current, next);
    this.post({ type: "vault-changed" });
  }

  /** Deletes the token and the cache from this device. */
  async forget(): Promise<void> {
    await this.close();
    await forgetVault(this.deps.storage);
    this.post({ type: "vault-changed" });
    this.setState("empty");
  }

  /** Tests only: stops listening to other tabs. */
  dispose(): void {
    this.channel?.close();
  }

  private publishing(): Pick<ReplicaOptions, "onPublish" | "onStatus" | "onChanged"> {
    const client = this.queryClient;
    return {
      onPublish: (published) => notifyManager.batch(() => publishAll(client, published)),
      onStatus: (status) => client.setQueryData(syncStatusQuery().queryKey, status),
      onChanged: () => {
        if (this.active?.mode === "unlocked") this.post({ type: "synced" });
      },
    };
  }

  private activate(mode: Active["mode"], replica: Replica, vault: Vault | null, sync: boolean) {
    const autoSync = this.deps.autoSync;
    const stop = autoSync ? startAutoSync(() => replica.sync(), autoSync) : () => {};
    this.active = { mode, replica, vault, stop };
    this.setState(mode);
    // the error lands in the sync status
    if (sync) replica.sync().catch(() => {});
  }

  private assertCurrent(generation: number, replica: Replica): void {
    if (generation === this.generation) return;
    replica.dispose();
    throw new SessionChangedError();
  }

  /** Ends the open session, if any, and clears what it published. Returns the new generation. */
  private async close(): Promise<number> {
    const generation = ++this.generation;
    const active = this.active;
    if (active) {
      this.active = null;
      active.stop();
      active.replica.dispose();
      await this.clearData();
    }
    return generation;
  }

  private async clearData(): Promise<void> {
    // reset first so mounted observers drop the data, then remove it from the cache
    await this.queryClient.resetQueries({ queryKey: zenmoneyKeys.all });
    this.queryClient.removeQueries({ queryKey: zenmoneyKeys.all });
  }

  private setState(state: KnownState): void {
    this.queryClient.setQueryData(this.stateQuery.queryKey, state);
  }

  private post(message: Message): void {
    this.channel?.postMessage(message);
  }

  private async receive(message: Message): Promise<void> {
    if (message.type === "synced") {
      if (this.active?.mode === "unlocked") this.active.replica.sync().catch(() => {});
      return;
    }
    // a demo is not tied to the vault
    if (this.active?.mode === "demo") return;
    await this.close();
    this.setState(await this.probe());
  }
}

function publishAll(client: QueryClient, published: Published): void {
  for (const name of ENTITY_NAMES) publishOne(client, published, name);
}

function publishOne<K extends EntityName>(
  client: QueryClient,
  published: { [P in K]?: Collection<Entities[P]> },
  name: K,
): void {
  const collection = published[name];
  if (collection) client.setQueryData(collectionQuery(name).queryKey, collection);
}

function defaultDeps(): SessionDeps {
  const browser = typeof window !== "undefined";
  return {
    storage: indexedDbStorage(),
    source: (token) => zenmoneySource(token),
    demoSource: () => fixtureSource(),
    channel:
      browser && typeof BroadcastChannel !== "undefined"
        ? () => new BroadcastChannel("qaramoney")
        : null,
    autoSync: browser ? browserAutoSyncEnv() : null,
  };
}

const sessions = new WeakMap<QueryClient, Session>();

/** The session of a QueryClient, created on first use. `deps` is for tests; the app never passes it. */
export function sessionFor(queryClient: QueryClient, deps?: SessionDeps): Session {
  let session = sessions.get(queryClient);
  if (!session) {
    session = new Session(queryClient, deps ?? defaultDeps());
    sessions.set(queryClient, session);
  }
  return session;
}

/** For route guards (`beforeLoad`), in the browser only. */
export const ensureSessionState = (queryClient: QueryClient): Promise<KnownState> => {
  const session = sessionFor(queryClient);
  return queryClient.ensureQueryData(session.stateQuery);
};

// ---- hooks ----

export function useSession(): SessionState {
  const session = sessionFor(useQueryClient());
  const { data, isError } = useQuery(session.stateQuery);
  // no readable storage (e.g. blocked by the browser): there is no vault to unlock; connecting will report why
  if (isError) return "empty";
  return data ?? "loading";
}

/** Rejects with InvalidTokenError for a token ZenMoney refuses; other errors are network or storage failures. */
export function useConnect() {
  const session = sessionFor(useQueryClient());
  return useMutation({
    mutationFn: (input: { token: string; passphrase: string }) => session.connect(input),
  });
}

/** Rejects with WrongPassphraseError or NoVaultError. */
export function useUnlock() {
  const session = sessionFor(useQueryClient());
  return useMutation({ mutationFn: (passphrase: string) => session.unlock(passphrase) });
}

export function useStartDemo() {
  const session = sessionFor(useQueryClient());
  return useMutation({ mutationFn: () => session.startDemo() });
}

export function useLock() {
  const session = sessionFor(useQueryClient());
  return useMutation({ mutationFn: () => session.lock() });
}

/** Rejects with WrongPassphraseError when `current` is wrong. */
export function useChangePassphrase() {
  const session = sessionFor(useQueryClient());
  return useMutation({
    mutationFn: (input: { current: string; next: string }) => session.changePassphrase(input),
  });
}

export function useForget() {
  const session = sessionFor(useQueryClient());
  return useMutation({ mutationFn: () => session.forget() });
}

// ---- for the entity modules ----

/** A published collection through `select`. Pending until the first sync or the cache publishes it. */
export function useCollection<K extends EntityName, T>(
  name: K,
  select: (collection: Collection<Entities[K]>) => T,
): UseQueryResult<T> {
  return useQuery({ ...collectionQuery(name), select });
}

/** The open replica for mutations. Throws NoSessionError when locked. */
export function useReplica(): () => Replica {
  const session = sessionFor(useQueryClient());
  return () => session.replica();
}

const isList = <T>(value: T | readonly T[]): value is readonly T[] => Array.isArray(value);

/** One row or several, as the array a save takes. */
export const toRows = <T>(rows: T | readonly T[]): T[] => (isList(rows) ? [...rows] : [rows]);
