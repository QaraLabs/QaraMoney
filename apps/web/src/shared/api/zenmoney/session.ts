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
// - Staying unlocked: on first load the state resolves 'loading' -> 'unlocked' directly when this device remembers
//   the vault's key (see the threat model in vault.ts), never passing through 'locked'; the unlock screen is reached
//   only when no usable remembered key exists. `useStayUnlocked()` reads and sets the choice (on by default);
//   `useConnect` and `useUnlock` take an optional `stayUnlocked` to set it with the same submit. Locking forgets the
//   remembered key and locks every tab.
// - Demo mode: `useStartDemo().mutate()` loads the synthetic dataset in memory. Only "the demo is on" is kept, in
//   this tab's sessionStorage, so a reload re-enters the demo with a fresh dataset (edits made in it are lost);
//   locking ends it.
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
import type { ReceiptDetails } from "./receipts";
import { ENTITY_NAMES, type Entities, type EntityName } from "./schema";
import { demoSource, zenmoneySource, type DataSource } from "./source";
import {
  forgetRememberedKey,
  forgetVault,
  indexedDbStorage,
  readStayUnlocked,
  Vault,
  writeStayUnlocked,
  type VaultStorage,
} from "./vault";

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
  /** "The demo is on" for this tab only (sessionStorage in the browser), so a reload re-enters it. */
  demoFlag: { get(): boolean; set(on: boolean): void };
}

const messageSchema = z.discriminatedUnion("type", [
  /** Another tab pulled or pushed changes: catch up with a cheap incremental sync. */
  z.object({ type: z.literal("synced") }),
  /** Another tab created, re-keyed or deleted the vault: any key this tab holds is stale. */
  z.object({ type: z.literal("vault-changed") }),
  /** Another tab locked and forgot the remembered key: lock here too. */
  z.object({ type: z.literal("locked") }),
]);
type Message = z.infer<typeof messageSchema>;

interface Active {
  readonly mode: "unlocked" | "demo";
  readonly replica: Replica;
  /** Holds the token; the session keeps it nowhere else. */
  readonly source: DataSource;
  readonly vault: Vault | null;
  readonly stop: () => void;
}

export class Session {
  private active: Active | null = null;
  /** Bumped on every transition; an operation that started under another generation must not activate. */
  private generation = 0;
  private readonly channel: BroadcastChannel | null;
  readonly stateQuery;
  /** "Stay unlocked on this device", read from the device records. Outside `zenmoneyKeys`, so locking keeps it. */
  readonly stayUnlockedQuery;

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
    this.stayUnlockedQuery = queryOptions({
      queryKey: sessionKeys.stayUnlocked(),
      queryFn: () => readStayUnlocked(this.deps.storage),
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

  /**
   * The state without the network: what is open, else what reopens without asking (this tab's demo, or the vault
   * with the key this device remembers), else whether this device has a vault. A remembered key resolves straight to
   * 'unlocked', so the first load never shows 'locked' on the way.
   */
  async probe(): Promise<KnownState> {
    const active = this.active;
    if (active) return active.mode;
    const resumed = await this.resume();
    if (resumed) return resumed;
    const exists = await Vault.exists(this.deps.storage);
    // another transition may have opened a session meanwhile; it wins
    return this.active?.mode ?? (exists ? "locked" : "empty");
  }

  /** The open replica. Throws NoSessionError when locked. */
  replica(): Replica {
    if (!this.active) throw new NoSessionError();
    return this.active.replica;
  }

  /** A receipt's items, asked of ZenMoney with this session's token. Throws NoSessionError when locked. */
  receipt(code: string): Promise<ReceiptDetails> {
    if (!this.active) throw new NoSessionError();
    return this.active.source.receipt(code);
  }

  /**
   * Validates the token with a first full sync, then stores it sealed under `passphrase`, with the replica.
   * `stayUnlocked`, when given, sets the device choice; with it on, the key is remembered.
   */
  async connect({
    token,
    passphrase,
    stayUnlocked,
  }: {
    token: string;
    passphrase: string;
    stayUnlocked?: boolean;
  }): Promise<void> {
    const generation = await this.close();
    const source = this.deps.source(token);
    const replica = createReplica(source, this.publishing());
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
    // before telling the other tabs, so they can reopen the new vault with it
    await this.keepKey(vault, stayUnlocked);
    this.post({ type: "vault-changed" });
    this.assertCurrent(generation, replica);
    await replica.attachPersistence((changes) => vault.writeCache(changes));
    this.assertCurrent(generation, replica);
    this.activate("unlocked", replica, source, vault, false);
  }

  /** Opens the token with the passphrase; the cache is published before the background sync (see openVault). */
  async unlock({
    passphrase,
    stayUnlocked,
  }: {
    passphrase: string;
    stayUnlocked?: boolean;
  }): Promise<void> {
    const generation = await this.close();
    const { vault, token } = await Vault.unlock(this.deps.storage, passphrase);
    if (generation !== this.generation) throw new SessionChangedError();
    await this.keepKey(vault, stayUnlocked);
    if (generation !== this.generation) throw new SessionChangedError();
    this.openVault(vault, token);
  }

  /** The synthetic dataset, in memory only; this tab remembers that the demo is on. */
  async startDemo(): Promise<void> {
    const generation = await this.close();
    const source = this.deps.demoSource();
    const replica = createReplica(source, this.publishing());
    await replica.sync();
    this.assertCurrent(generation, replica);
    this.activate("demo", replica, source, null, false);
  }

  /**
   * Drops the decrypted replica and the key from memory, forgets the remembered key and locks the other tabs. The
   * vault stays on the device. In the demo it only ends the demo.
   */
  async lock(): Promise<void> {
    const demo = this.active?.mode === "demo";
    await this.close();
    if (!demo) {
      await forgetRememberedKey(this.deps.storage);
      this.post({ type: "locked" });
    }
    this.setState(await this.probe());
  }

  async changePassphrase({ current, next }: { current: string; next: string }): Promise<void> {
    const vault = this.active?.vault;
    if (!vault) throw new NoSessionError();
    await vault.changePassphrase(current, next);
    // the old key no longer opens anything; the new one replaces it when the device stays unlocked
    await this.keepKey(vault);
    this.post({ type: "vault-changed" });
  }

  /**
   * The stored ZenMoney token, opened with the passphrase: the open session keeps the token only inside its data
   * source, and asking for the passphrase again keeps a token on screen behind more than an unlocked device.
   */
  async revealToken(passphrase: string): Promise<string> {
    if (!this.active?.vault) throw new NoSessionError();
    return (await Vault.unlock(this.deps.storage, passphrase)).token;
  }

  /** Deletes the token, the cache, the remembered key and the stay-unlocked choice from this device. */
  async forget(): Promise<void> {
    await this.close();
    await forgetVault(this.deps.storage);
    this.post({ type: "vault-changed" });
    this.queryClient.setQueryData(this.stayUnlockedQuery.queryKey, true);
    this.setState("empty");
  }

  /** Sets "stay unlocked on this device". Off forgets the remembered key at once; on remembers the open vault's key. */
  async setStayUnlocked(value: boolean): Promise<void> {
    await writeStayUnlocked(this.deps.storage, value);
    this.queryClient.setQueryData(this.stayUnlockedQuery.queryKey, value);
    const vault = this.active?.vault;
    if (!value) await forgetRememberedKey(this.deps.storage);
    else if (vault) await vault.remember();
  }

  /** Tests only: stops listening to other tabs. */
  dispose(): void {
    this.channel?.close();
  }

  /** Reopens without asking: this tab's demo, or the vault with the key remembered on this device. */
  private async resume(): Promise<Active["mode"] | null> {
    const generation = this.generation;
    if (this.deps.demoFlag.get()) {
      const source = this.deps.demoSource();
      const replica = createReplica(source, this.publishing());
      try {
        await replica.sync();
      } catch {
        replica.dispose();
        this.deps.demoFlag.set(false);
        return null;
      }
      if (generation !== this.generation || this.active) {
        replica.dispose();
        return null;
      }
      this.activate("demo", replica, source, null, false);
      return "demo";
    }
    const resumed = await Vault.resume(this.deps.storage);
    if (!resumed) return null;
    if (generation !== this.generation || this.active) return null;
    this.openVault(resumed.vault, resumed.token);
    return "unlocked";
  }

  /** Applies `stayUnlocked` when given, then remembers the vault's key or forgets any remembered one. */
  private async keepKey(vault: Vault, stayUnlocked?: boolean): Promise<void> {
    if (stayUnlocked !== undefined) {
      await writeStayUnlocked(this.deps.storage, stayUnlocked);
      this.queryClient.setQueryData(this.stayUnlockedQuery.queryKey, stayUnlocked);
    }
    if (await readStayUnlocked(this.deps.storage)) await vault.remember();
    else await forgetRememberedKey(this.deps.storage);
  }

  /**
   * Opens the session as soon as the key opened the token, so the app shell shows while the cache is still being read.
   * The screens show their placeholders until the cache is published; the sync waits for it and starts from its cursor.
   */
  private openVault(vault: Vault, token: string): void {
    const source = this.deps.source(token);
    const replica = createReplica(source, {
      ...this.publishing(),
      persist: (changes) => vault.writeCache(changes),
    });
    void replica.restore(vault.loadCache());
    this.activate("unlocked", replica, source, vault, true);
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

  private activate(
    mode: Active["mode"],
    replica: Replica,
    source: DataSource,
    vault: Vault | null,
    sync: boolean,
  ) {
    const autoSync = this.deps.autoSync;
    const stop = autoSync ? startAutoSync(() => replica.sync(), autoSync) : () => {};
    this.active = { mode, replica, source, vault, stop };
    if (mode === "demo") this.deps.demoFlag.set(true);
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
      if (active.mode === "demo") this.deps.demoFlag.set(false);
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
    // the choice may have been reset by a forget in that tab
    if (message.type === "vault-changed") {
      void this.queryClient.invalidateQueries({ queryKey: this.stayUnlockedQuery.queryKey });
    }
    // a demo is not tied to the vault
    if (this.active?.mode === "demo") return;
    // a key this tab holds may be stale; reopen with the remembered key when there is one ('locked' after a lock)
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

const DEMO_FLAG = "qaramoney-demo";

function defaultDeps(): SessionDeps {
  const browser = typeof window !== "undefined";
  return {
    storage: indexedDbStorage(),
    source: (token) => zenmoneySource(token),
    demoSource,
    channel:
      browser && typeof BroadcastChannel !== "undefined"
        ? () => new BroadcastChannel("qaramoney")
        : null,
    autoSync: browser ? browserAutoSyncEnv() : null,
    demoFlag: {
      // sessionStorage is per tab and gone with it; blocked storage (or the server) means no demo to reopen
      get: () => {
        try {
          return sessionStorage.getItem(DEMO_FLAG) === "on";
        } catch {
          return false;
        }
      },
      set: (on) => {
        try {
          if (on) sessionStorage.setItem(DEMO_FLAG, "on");
          else sessionStorage.removeItem(DEMO_FLAG);
        } catch {
          // not remembered: a reload leaves the demo
        }
      },
    },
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

/**
 * Rejects with InvalidTokenError for a token ZenMoney refuses; other errors are network or storage failures.
 * `stayUnlocked` sets the device choice with the same submit; omitted, the stored choice applies (on by default).
 */
export function useConnect() {
  const session = sessionFor(useQueryClient());
  return useMutation({
    mutationFn: (input: { token: string; passphrase: string; stayUnlocked?: boolean }) =>
      session.connect(input),
  });
}

/**
 * Rejects with WrongPassphraseError or NoVaultError. `stayUnlocked` sets the device choice with the same submit;
 * omitted, the stored choice applies.
 */
export function useUnlock() {
  const session = sessionFor(useQueryClient());
  return useMutation({
    mutationFn: (input: { passphrase: string; stayUnlocked?: boolean }) => session.unlock(input),
  });
}

/**
 * "Stay unlocked on this device" (on by default). Turning it off forgets the remembered key at once, so the next
 * open asks for the passphrase; turning it on while unlocked remembers the key now.
 */
export function useStayUnlocked(): { value: boolean; set: (value: boolean) => void } {
  const session = sessionFor(useQueryClient());
  const { data } = useQuery(session.stayUnlockedQuery);
  const { mutate } = useMutation({
    mutationFn: (value: boolean) => session.setStayUnlocked(value),
  });
  return { value: data ?? true, set: mutate };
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

/** Rejects with WrongPassphraseError for a wrong passphrase. */
export function useRevealToken() {
  const session = sessionFor(useQueryClient());
  return useMutation({ mutationFn: (passphrase: string) => session.revealToken(passphrase) });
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
