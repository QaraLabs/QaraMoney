import { QueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { ZenMoneyError } from "./client";
import { demoDiff, demoIds } from "./fixture";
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
  };
  return { source, pulls: () => pulls };
}

const sessions: Session[] = [];
let channelName = "";

function setup(shared?: {
  storage: ReturnType<typeof memoryStorage>;
  server: ReturnType<typeof fakeServer>;
}) {
  const storage = shared?.storage ?? memoryStorage();
  const server = shared?.server ?? fakeServer();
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
          },
    demoSource: () => ({
      pull: async (ts) => (ts === 0 ? structuredClone(d) : { serverTimestamp: T0 }),
      push: async (c) => ({ ...structuredClone(c), serverTimestamp: T0 + 1 }),
    }),
    channel: () => new BroadcastChannel(channelName),
    autoSync: null,
    iterations: 1000,
  };
  const session = sessionFor(queryClient, deps);
  sessions.push(session);
  const state = () => queryClient.getQueryData(session.stateQuery.queryKey);
  const collection = <K extends Parameters<typeof collectionQuery>[0]>(name: K) =>
    queryClient.getQueryData(collectionQuery(name).queryKey);
  return { storage, server, queryClient, session, state, collection };
}

afterEach(() => {
  for (const s of sessions.splice(0)) s.dispose();
});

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

  it("lock drops the replica from memory; unlock publishes the cache before any network, then syncs", async () => {
    freshChannel();
    const { session, state, collection, queryClient, server } = setup();
    await session.connect({ token: "good-token", passphrase: "p" });
    await session.lock();
    expect(state()).toBe("locked");
    expect(queryClient.getQueryCache().findAll({ queryKey: zenmoneyKeys.all })).toHaveLength(0);
    expect(() => session.replica()).toThrow(NoSessionError);

    await expect(session.unlock("wrong")).rejects.toBeInstanceOf(WrongPassphraseError);
    expect(state()).toBe("locked");
    const pullsBefore = server.pulls();
    const unlocking = session.unlock("p");
    await unlocking;
    expect(state()).toBe("unlocked");
    expect(collection("transaction")?.list).toHaveLength(d.transaction?.length ?? 0);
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
    await session.changePassphrase({ current: "old", next: "new" });
    await session.lock();
    await expect(session.unlock("old")).rejects.toBeInstanceOf(WrongPassphraseError);
    await session.unlock("new");
    expect(state()).toBe("unlocked");
    await session.forget();
    expect(state()).toBe("empty");
    expect(storage.records.size).toBe(0);
  });
});

describe("session across tabs", () => {
  it("another tab's sync, passphrase change and forget reach this tab", async () => {
    freshChannel();
    const a = setup();
    const b = setup({ storage: a.storage, server: a.server });
    expect(await b.queryClient.fetchQuery(b.session.stateQuery)).toBe("empty");

    await a.session.connect({ token: "good-token", passphrase: "p" });
    await vi.waitFor(() => expect(b.state()).toBe("locked"));
    await b.session.unlock("p");

    const t = a.collection("transaction")?.list[0];
    if (!t) throw new Error("published transactions");
    await a.session.replica().save({ transaction: [{ ...t, comment: "from tab A" }] });
    // B hears "synced" and pulls incrementally
    await vi.waitFor(() =>
      expect(b.collection("transaction")?.byId.get(t.id)?.comment).toBe("from tab A"),
    );

    await a.session.changePassphrase({ current: "p", next: "q" });
    await vi.waitFor(() => expect(b.state()).toBe("locked"));
    expect(b.collection("transaction")).toBeUndefined();

    await a.session.forget();
    await vi.waitFor(() => expect(b.state()).toBe("empty"));
  });
});
