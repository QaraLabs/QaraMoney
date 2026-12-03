import { QueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { z } from "zod";

import { ZenMoneyError } from "./client";
import { demoDiff, demoIds } from "./fixture";
import { demoReceipt } from "./receipts";
import { collectionQuery, syncStatusQuery, zenmoneyKeys } from "./keys";
import type { DiffPayload, DiffResponse } from "./schema";
import {
  InvalidTokenError,
  NoSessionError,
  sessionFor,
  type Session,
  type SessionDeps,
} from "./session";
import type { DataSource } from "./source";
import { memoryStorage, WrongPassphraseError } from "./vault";

const d = demoDiff(new Date(2026, 10, 18));
const T0 = d.serverTimestamp;

/** A tiny ZenMoney: the demo data plus every push, answered by cursor. */
function fakeServer() {
  const pushes: { ts: number; payload: DiffPayload }[] = [];
  let clock = T0;
  let pulls = 0;
  const since = (ts: number): DiffResponse => {
    const merged: DiffResponse = { serverTimestamp: clock };
    for (const p of pushes) {
      if (p.ts <= ts) continue;
      merged.transaction = [...(merged.transaction ?? []), ...(p.payload.transaction ?? [])];
    }
    return merged;
  };
  const source: DataSource = {
    pull: async (ts) => {
      pulls++;
      if (ts === 0) {
        const full = structuredClone(d);
        const changes = since(0).transaction ?? [];
        const ids = new Set(changes.map((t) => t.id));
        return {
          ...full,
          serverTimestamp: clock,
          transaction: [...(full.transaction ?? []).filter((t) => !ids.has(t.id)), ...changes],
        };
      }
      return since(ts);
    },
    push: async (payload) => {
      clock += 1;
      pushes.push({ ts: clock, payload: structuredClone(payload) });
      return { ...structuredClone(payload), serverTimestamp: clock };
    },
    receipt: async (code) => demoReceipt(code),
  };
  return { source, pulls: () => pulls };
}

const sessions: Session[] = [];
let channelName = "";

/** sessionStorage of one tab: survives a reload of that tab, not shared with others. */
function tabStorage() {
  let on = false;
  return { get: () => on, set: (value: boolean) => void (on = value) };
}

function setup(shared?: {
  storage: ReturnType<typeof memoryStorage>;
  server: ReturnType<typeof fakeServer>;
  demoFlag?: ReturnType<typeof tabStorage>;
}) {
  const storage = shared?.storage ?? memoryStorage();
  const server = shared?.server ?? fakeServer();
  const demoFlag = shared?.demoFlag ?? tabStorage();
  const queryClient = new QueryClient();
  const deps: SessionDeps = {
    storage,
    source: (token) =>
      token === "good-token"
        ? server.source
        : {
            pull: async () => {
              throw new ZenMoneyError(401, { error: { message: "Unauthorized" } });
            },
            push: async () => {
              throw new ZenMoneyError(401, null);
            },
            receipt: async (code) => demoReceipt(code),
          },
    demoSource: () => ({
      pull: async (ts) => (ts === 0 ? structuredClone(d) : { serverTimestamp: T0 }),
      push: async (c) => ({ ...structuredClone(c), serverTimestamp: T0 + 1 }),
      receipt: async (code) => demoReceipt(code),
    }),
    channel: () => new BroadcastChannel(channelName),
    autoSync: null,
    iterations: 1000,
    demoFlag,
  };
  const session = sessionFor(queryClient, deps);
  sessions.push(session);
  const state = () => queryClient.getQueryData(session.stateQuery.queryKey);
  const collection = <K extends Parameters<typeof collectionQuery>[0]>(name: K) =>
    queryClient.getQueryData(collectionQuery(name).queryKey);
  return { storage, server, demoFlag, queryClient, session, state, collection };
}

afterEach(() => {
  for (const s of sessions.splice(0)) s.dispose();
});

/** How many pulls the server had answered when the transactions were first published. */
function pullsWhenPublished(queryClient: QueryClient, pulls: () => number) {
  let seen: number | undefined;
  queryClient.getQueryCache().subscribe(() => {
    if (seen === undefined && queryClient.getQueryData(collectionQuery("transaction").queryKey)) {
      seen = pulls();
    }
  });
  return () => seen;
}

let n = 0;
const freshChannel = () => {
  channelName = `qaramoney-test-${n++}`;
};

describe("session", () => {
  it("probes the device: empty without a vault", async () => {
    freshChannel();
    const { queryClient, session } = setup();
    expect(await queryClient.fetchQuery(session.stateQuery)).toBe("empty");
    expect(() => session.replica()).toThrow(NoSessionError);
  });

  it("a refused token is a typed error and stores nothing", async () => {
    freshChannel();
    const { session, storage, queryClient } = setup();
    await expect(session.connect({ token: "bad", passphrase: "p" })).rejects.toBeInstanceOf(
      InvalidTokenError,
    );
    expect(storage.records.size).toBe(0);
    expect(queryClient.getQueryCache().findAll({ queryKey: zenmoneyKeys.all })).toHaveLength(0);
    expect(() => session.replica()).toThrow(NoSessionError);
  });

  it("connect syncs, seals the token and the replica, and publishes visible collections", async () => {
    freshChannel();
    const { session, storage, state, collection, queryClient } = setup();
    await session.connect({ token: "good-token", passphrase: "p" });
    expect(state()).toBe("unlocked");
    expect(collection("transaction")?.list).toHaveLength(d.transaction?.length ?? 0);
    const accounts = collection("account");
    expect(accounts?.byId.has(demoIds.account.wallet)).toBe(true);
    expect(accounts?.byId.has(demoIds.account.service)).toBe(false);
    expect(collection("reminder")?.byId.has(demoIds.reminder.service)).toBe(false);
    expect(collection("reminderMarker")?.byId.has(demoIds.marker.service)).toBe(false);
    expect(queryClient.getQueryData(syncStatusQuery().queryKey)).toMatchObject({
      syncing: false,
      error: null,
    });
    expect([...storage.records.keys()]).toEqual(
      expect.arrayContaining(["meta", "cursor", "collection:transaction", "collection:account"]),
    );
  });

  it("a save is published at once; untouched collections keep their references", async () => {
    freshChannel();
    const { session, collection } = setup();
    await session.connect({ token: "good-token", passphrase: "p" });
    const tags = collection("tag");
    const t = collection("transaction")?.list[0];
    if (!t) throw new Error("published transactions");
    const saving = session.replica().save({ transaction: [{ ...t, comment: "now" }] });
    expect(collection("transaction")?.byId.get(t.id)?.comment).toBe("now");
    await saving;
    expect(collection("transaction")?.byId.get(t.id)?.comment).toBe("now");
    expect(collection("tag")).toBe(tags);
  });

  it("lock drops the replica from memory; unlock opens at once, publishes the cache before any network, then syncs", async () => {
    freshChannel();
    const { session, state, collection, queryClient, server } = setup();
    await session.connect({ token: "good-token", passphrase: "p" });
    await session.lock();
    expect(state()).toBe("locked");
    expect(queryClient.getQueryCache().findAll({ queryKey: zenmoneyKeys.all })).toHaveLength(0);
    expect(() => session.replica()).toThrow(NoSessionError);

    await expect(session.unlock({ passphrase: "wrong" })).rejects.toBeInstanceOf(
      WrongPassphraseError,
    );
    expect(state()).toBe("locked");
    const pullsBefore = server.pulls();
    const pullsAtPublish = pullsWhenPublished(queryClient, server.pulls);
    await session.unlock({ passphrase: "p" });
    expect(state()).toBe("unlocked");
    await vi.waitFor(() =>
      expect(collection("transaction")?.list).toHaveLength(d.transaction?.length ?? 0),
    );
    expect(pullsAtPublish()).toBe(pullsBefore);
    // the background sync is incremental, from the cached cursor
    await vi.waitFor(() => expect(server.pulls()).toBe(pullsBefore + 1));
  });

  it("the demo stores nothing and ends on lock", async () => {
    freshChannel();
    const { session, storage, state, collection } = setup();
    await session.startDemo();
    expect(state()).toBe("demo");
    expect(collection("account")?.byId.has(demoIds.account.service)).toBe(false);
    expect(storage.records.size).toBe(0);
    await session.lock();
    expect(state()).toBe("empty");
    expect(collection("account")).toBeUndefined();
  });

  it("changes the passphrase and forgets everything", async () => {
    freshChannel();
    const { session, storage, state } = setup();
    await session.connect({ token: "good-token", passphrase: "old" });
    await expect(session.changePassphrase({ current: "bad", next: "new" })).rejects.toBeInstanceOf(
      WrongPassphraseError,
    );
    await expect(session.revealToken("bad")).rejects.toBeInstanceOf(WrongPassphraseError);
    expect(await session.revealToken("old")).toBe("good-token");
    await session.changePassphrase({ current: "old", next: "new" });
    await session.lock();
    await expect(session.unlock({ passphrase: "old" })).rejects.toBeInstanceOf(
      WrongPassphraseError,
    );
    await session.unlock({ passphrase: "new" });
    expect(state()).toBe("unlocked");
    await session.forget();
    expect(state()).toBe("empty");
    expect(storage.records.size).toBe(0);
  });
});

describe("session across tabs", () => {
  it("another tab's connect, sync, passphrase change and forget reach this tab", async () => {
    freshChannel();
    const a = setup();
    const b = setup({ storage: a.storage, server: a.server });
    expect(await b.queryClient.fetchQuery(b.session.stateQuery)).toBe("empty");

    // A remembers the new vault's key before telling B, so B opens it too
    await a.session.connect({ token: "good-token", passphrase: "p" });
    await vi.waitFor(() => expect(b.state()).toBe("unlocked"));

    const t = a.collection("transaction")?.list[0];
    if (!t) throw new Error("published transactions");
    await a.session.replica().save({ transaction: [{ ...t, comment: "from tab A" }] });
    // B hears "synced" and pulls incrementally
    await vi.waitFor(() =>
      expect(b.collection("transaction")?.byId.get(t.id)?.comment).toBe("from tab A"),
    );

    // B's key is stale; it reopens with the new remembered one
    const before = b.session.replica();
    await a.session.changePassphrase({ current: "p", next: "q" });
    await vi.waitFor(() => expect(b.session.replica()).not.toBe(before));
    await vi.waitFor(() => expect(b.state()).toBe("unlocked"));

    await a.session.forget();
    await vi.waitFor(() => expect(b.state()).toBe("empty"));
  });

  it("locking one tab locks the others, and without a remembered key they stay locked", async () => {
    freshChannel();
    const a = setup();
    const b = setup({ storage: a.storage, server: a.server });
    await a.session.connect({ token: "good-token", passphrase: "p" });
    await vi.waitFor(() => expect(b.state()).toBe("unlocked"));
    await a.session.lock();
    await vi.waitFor(() => expect(b.state()).toBe("locked"));
    expect(b.collection("transaction")).toBeUndefined();
    // a reload of B would not reopen it either
    const reloaded = setup({ storage: a.storage, server: a.server });
    expect(await reloaded.queryClient.fetchQuery(reloaded.session.stateQuery)).toBe("locked");
  });

  it("with stay unlocked off, another tab's passphrase change locks this one", async () => {
    freshChannel();
    const a = setup();
    const b = setup({ storage: a.storage, server: a.server });
    await a.session.connect({ token: "good-token", passphrase: "p", stayUnlocked: false });
    await vi.waitFor(() => expect(b.state()).toBe("locked"));
    await b.session.unlock({ passphrase: "p" });
    await a.session.changePassphrase({ current: "p", next: "q" });
    await vi.waitFor(() => expect(b.state()).toBe("locked"));
  });
});

describe("session across reloads", () => {
  /** A reload of the tab: a new QueryClient and session on the same device storage and tab storage. */
  const reload = (tab: ReturnType<typeof setup>) =>
    setup({ storage: tab.storage, server: tab.server, demoFlag: tab.demoFlag });

  /** Every state the reloaded tab published, in order. */
  function states(tab: ReturnType<typeof setup>) {
    const seen: unknown[] = [];
    tab.queryClient.getQueryCache().subscribe(() => {
      const value = tab.state();
      if (value !== undefined && seen.at(-1) !== value) seen.push(value);
    });
    return seen;
  }

  it("an unlocked vault reopens after a reload without the passphrase, straight to unlocked", async () => {
    freshChannel();
    const tab = setup();
    await tab.session.lock();
    await tab.session.connect({ token: "good-token", passphrase: "p" });
    const remembered = tab.storage.deviceRecords.get("remembered-key");
    // the key object itself, cloned as IndexedDB clones it: non-extractable, never bytes or the passphrase
    expect(remembered).toMatchObject({ vault: expect.any(String) });
    const key = z.object({ key: z.instanceof(CryptoKey) }).parse(remembered).key;
    expect(key.extractable).toBe(false);
    expect(Object.keys(remembered ?? {}).sort()).toEqual(["key", "vault"]);

    const next = reload(tab);
    const seen = states(next);
    const pullsBefore = tab.server.pulls();
    const pullsAtPublish = pullsWhenPublished(next.queryClient, tab.server.pulls);
    // the session opens with the key, before the cache is read; the cache follows, before any network
    expect(await next.queryClient.fetchQuery(next.session.stateQuery)).toBe("unlocked");
    expect(seen).toEqual(["unlocked"]);
    expect(() => next.session.replica()).not.toThrow();
    await vi.waitFor(() =>
      expect(next.collection("transaction")?.list).toHaveLength(d.transaction?.length ?? 0),
    );
    expect(pullsAtPublish()).toBe(pullsBefore);
    await vi.waitFor(() => expect(tab.server.pulls()).toBe(pullsBefore + 1));
  });

  it("after a lock a reload asks for the passphrase", async () => {
    freshChannel();
    const tab = setup();
    await tab.session.connect({ token: "good-token", passphrase: "p" });
    await tab.session.lock();
    expect(tab.storage.deviceRecords.has("remembered-key")).toBe(false);
    const next = reload(tab);
    expect(await next.queryClient.fetchQuery(next.session.stateQuery)).toBe("locked");
  });

  it("with stay unlocked off nothing is remembered, and turning it off forgets the key at once", async () => {
    freshChannel();
    const tab = setup();
    await tab.session.connect({ token: "good-token", passphrase: "p", stayUnlocked: false });
    expect(tab.storage.deviceRecords.has("remembered-key")).toBe(false);
    expect(await tab.queryClient.fetchQuery(tab.session.stayUnlockedQuery)).toBe(false);
    const next = reload(tab);
    expect(await next.queryClient.fetchQuery(next.session.stateQuery)).toBe("locked");
    expect(await next.queryClient.fetchQuery(next.session.stayUnlockedQuery)).toBe(false);

    // on again while unlocked remembers the open vault's key; off forgets it
    await next.session.unlock({ passphrase: "p" });
    expect(next.storage.deviceRecords.has("remembered-key")).toBe(false);
    await next.session.setStayUnlocked(true);
    expect(next.storage.deviceRecords.has("remembered-key")).toBe(true);
    await next.session.setStayUnlocked(false);
    expect(next.storage.deviceRecords.has("remembered-key")).toBe(false);
    const off = reload(next);
    expect(await off.queryClient.fetchQuery(off.session.stateQuery)).toBe("locked");

    // the unlock screen can turn it back on with the same submit
    await next.session.lock();
    await next.session.unlock({ passphrase: "p", stayUnlocked: true });
    const last = reload(next);
    expect(await last.queryClient.fetchQuery(last.session.stateQuery)).toBe("unlocked");
  });

  it("a passphrase change remembers the new key in place of the old one", async () => {
    freshChannel();
    const tab = setup();
    await tab.session.connect({ token: "good-token", passphrase: "old" });
    const before = z
      .object({ vault: z.string() })
      .parse(tab.storage.deviceRecords.get("remembered-key"));
    await tab.session.changePassphrase({ current: "old", next: "new" });
    const after = z
      .object({ vault: z.string() })
      .parse(tab.storage.deviceRecords.get("remembered-key"));
    const meta = z.object({ id: z.string() }).parse(tab.storage.records.get("meta"));
    expect(after.vault).not.toBe(before.vault);
    expect(after.vault).toBe(meta.id);

    const next = reload(tab);
    expect(await next.queryClient.fetchQuery(next.session.stateQuery)).toBe("unlocked");
    await next.session.lock();
    await expect(next.session.unlock({ passphrase: "old" })).rejects.toBeInstanceOf(
      WrongPassphraseError,
    );
  });

  it("forget leaves nothing on the device", async () => {
    freshChannel();
    const tab = setup();
    await tab.session.connect({ token: "good-token", passphrase: "p", stayUnlocked: true });
    await tab.session.forget();
    expect(tab.storage.records.size).toBe(0);
    expect(tab.storage.deviceRecords.size).toBe(0);
    const next = reload(tab);
    expect(await next.queryClient.fetchQuery(next.session.stateQuery)).toBe("empty");
  });

  it("a remembered key for another vault is rejected and removed", async () => {
    freshChannel();
    const tab = setup();
    await tab.session.connect({ token: "good-token", passphrase: "p" });
    const remembered = z
      .object({ vault: z.string(), key: z.instanceof(CryptoKey) })
      .parse(tab.storage.deviceRecords.get("remembered-key"));
    tab.storage.deviceRecords.set("remembered-key", { ...remembered, vault: "another-vault" });
    const next = reload(tab);
    expect(await next.queryClient.fetchQuery(next.session.stateQuery)).toBe("locked");
    expect(tab.storage.deviceRecords.has("remembered-key")).toBe(false);
  });

  it("the demo survives a reload of its tab with a fresh dataset, and leaving it ends that", async () => {
    freshChannel();
    const tab = setup();
    await tab.session.startDemo();
    const next = reload(tab);
    const seen = states(next);
    expect(await next.queryClient.fetchQuery(next.session.stateQuery)).toBe("demo");
    expect(seen).toEqual(["demo"]);
    expect(next.collection("account")?.byId.has(demoIds.account.wallet)).toBe(true);
    // nothing of the demo is stored on the device
    expect(next.storage.records.size).toBe(0);
    expect(next.storage.deviceRecords.size).toBe(0);
    // another tab does not inherit it
    const other = setup({ storage: tab.storage, server: tab.server });
    expect(await other.queryClient.fetchQuery(other.session.stateQuery)).toBe("empty");

    await next.session.lock();
    expect(next.state()).toBe("empty");
    const last = reload(next);
    expect(await last.queryClient.fetchQuery(last.session.stateQuery)).toBe("empty");
  });
});
