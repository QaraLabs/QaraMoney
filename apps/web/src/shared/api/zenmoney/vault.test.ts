import { describe, expect, it, vi } from "vite-plus/test";
import { z } from "zod";

import { demoDiff } from "./fixture";
import type { Snapshot } from "./replica";
import {
  memoryStorage,
  NoVaultError,
  PBKDF2_ITERATIONS,
  Vault,
  VaultChangedError,
  WrongPassphraseError,
  forgetVault,
  readStayUnlocked,
  writeStayUnlocked,
} from "./vault";

const fast = { iterations: 1000 };
const d = demoDiff(new Date(2026, 10, 18));
const snapshot: Snapshot = {
  cursor: d.serverTimestamp,
  collections: { tag: d.tag ?? [], merchant: d.merchant ?? [], transaction: d.transaction ?? [] },
};
/** Every byte buffer inside a stored record, decoded, so a test can look for plaintext. */
function bytes(value: unknown): string {
  if (value instanceof ArrayBuffer) return new TextDecoder("latin1").decode(value);
  if (typeof value === "object" && value !== null) return Object.values(value).map(bytes).join("|");
  return String(value);
}
const ivOf = (record: unknown) =>
  z
    .object({ iv: z.instanceof(ArrayBuffer) })
    .transform((r) => bytes(r.iv))
    .parse(record);

describe("vault", () => {
  it("stores the token sealed and opens it only with the right passphrase", async () => {
    const storage = memoryStorage();
    expect(await Vault.exists(storage)).toBe(false);
    await expect(Vault.unlock(storage, "x")).rejects.toBeInstanceOf(NoVaultError);
    await Vault.create(storage, "secret-token", "correct horse", fast);
    expect(await Vault.exists(storage)).toBe(true);
    expect([...storage.records.values()].map(bytes).join()).not.toContain("secret-token");
    const { token } = await Vault.unlock(storage, "correct horse");
    expect(token).toBe("secret-token");
    await expect(Vault.unlock(storage, "wrong")).rejects.toBeInstanceOf(WrongPassphraseError);
  });

  it("derives keys with at least 600k PBKDF2 iterations by default and stores the count", async () => {
    const storage = memoryStorage();
    await Vault.create(storage, "t", "p");
    expect(PBKDF2_ITERATIONS).toBeGreaterThanOrEqual(600_000);
    expect(storage.records.get("meta")).toMatchObject({ iterations: PBKDF2_ITERATIONS });
  });

  it("seals each collection separately and writes the changed ones with the cursor in one transaction", async () => {
    const storage = memoryStorage();
    const vault = await Vault.create(storage, "t", "p", fast);
    const commit = vi.spyOn(storage, "commit");
    await vault.writeCache(snapshot);
    expect(commit).toHaveBeenCalledOnce();
    expect([...(commit.mock.calls[0]?.[0].keys() ?? [])].sort()).toEqual([
      "collection:merchant",
      "collection:tag",
      "collection:transaction",
      "cursor",
    ]);
    const firstTags = storage.records.get("collection:tag");
    // the plaintext would contain the payee; the stored bytes do not
    expect(JSON.stringify(d.transaction)).toContain("Green Market");
    expect(bytes(storage.records.get("collection:transaction"))).not.toContain("Green Market");

    await vault.writeCache({ cursor: d.serverTimestamp + 5, collections: { merchant: [] } });
    expect(storage.records.get("collection:tag")).toEqual(firstTags);
    const { vault: reopened } = await Vault.unlock(storage, "p");
    expect(await reopened.loadCache()).toEqual({
      cursor: d.serverTimestamp + 5,
      collections: { ...snapshot.collections, merchant: [] },
    });
  });

  it("uses a fresh IV for every seal", async () => {
    const storage = memoryStorage();
    const vault = await Vault.create(storage, "t", "p", fast);
    await vault.writeCache(snapshot);
    const first = storage.records.get("collection:tag");
    await vault.writeCache(snapshot);
    const second = storage.records.get("collection:tag");
    expect(ivOf(first)).toHaveLength(12);
    expect(ivOf(first)).not.toBe(ivOf(second));
    expect(ivOf(storage.records.get("cursor"))).not.toBe(ivOf(first));
  });

  it("drops the whole cache when any part fails to open or to parse, or was moved to another slot", async () => {
    const tampered = memoryStorage();
    const vault = await Vault.create(tampered, "t", "p", fast);
    await vault.writeCache(snapshot);
    tampered.records.set("collection:merchant", tampered.records.get("collection:tag"));
    expect(await vault.loadCache()).toBeUndefined();

    const old = memoryStorage();
    const oldVault = await Vault.create(old, "t", "p", fast);
    // a row that no longer matches the schema, as a cache from an older version could hold
    await oldVault.writeCache({
      cursor: 5,
      collections: { tag: [Object.assign({}, d.tag?.[0] ?? never(), { title: 5 })] },
    });
    expect(await oldVault.loadCache()).toBeUndefined();
    expect(await (await Vault.create(memoryStorage(), "t", "p", fast)).loadCache()).toBeUndefined();
  });

  it("reads a large collection whole and in order, and drops it for one bad row late in it", async () => {
    const storage = memoryStorage();
    const vault = await Vault.create(storage, "t", "p", fast);
    const rows = Array.from({ length: 4500 }, (_, i) => ({
      ...(d.transaction?.[i % (d.transaction?.length ?? 1)] ?? never()),
      id: `row-${i}`,
    }));
    await vault.writeCache({ cursor: 5, collections: { transaction: rows } });
    expect(await vault.loadCache()).toEqual({ cursor: 5, collections: { transaction: rows } });

    await vault.writeCache({
      cursor: 6,
      collections: { transaction: [...rows, { ...rows[0], date: "yesterday" }] },
    });
    expect(await vault.loadCache()).toBeUndefined();
  });

  it("changes the passphrase by re-sealing everything; the old one stops working", async () => {
    const storage = memoryStorage();
    const vault = await Vault.create(storage, "tok", "old passphrase", fast);
    await vault.writeCache(snapshot);
    const before = new Map(storage.records);
    await expect(vault.changePassphrase("wrong", "new passphrase")).rejects.toBeInstanceOf(
      WrongPassphraseError,
    );
    expect(storage.records).toEqual(before);

    await vault.changePassphrase("old passphrase", "new passphrase");
    await expect(Vault.unlock(storage, "old passphrase")).rejects.toBeInstanceOf(
      WrongPassphraseError,
    );
    const { vault: reopened, token } = await Vault.unlock(storage, "new passphrase");
    expect(token).toBe("tok");
    expect(await reopened.loadCache()).toEqual(snapshot);
    // the running vault keeps writing with the new key
    await vault.writeCache({ cursor: 9, collections: { merchant: [] } });
    expect((await reopened.loadCache())?.cursor).toBe(9);
  });

  it("refuses to write once the vault was replaced or forgotten elsewhere", async () => {
    const storage = memoryStorage();
    const stale = await Vault.create(storage, "t", "p", fast);
    const replaced = await Vault.create(storage, "t2", "p2", fast);
    await expect(stale.writeCache(snapshot)).rejects.toBeInstanceOf(VaultChangedError);
    expect(storage.records.has("cursor")).toBe(false);
    await replaced.writeCache(snapshot);

    await forgetVault(storage);
    expect(await Vault.exists(storage)).toBe(false);
    await expect(replaced.writeCache(snapshot)).rejects.toBeInstanceOf(VaultChangedError);
    expect(storage.records.size).toBe(0);
  });
});

describe("remembered key", () => {
  it("reopens the vault with the remembered key object, cloned as IndexedDB clones it", async () => {
    const storage = memoryStorage();
    const vault = await Vault.create(storage, "secret-token", "p", fast);
    await vault.writeCache(snapshot);
    expect(await Vault.resume(storage)).toBeUndefined();
    await vault.remember();
    const resumed = await Vault.resume(storage);
    expect(resumed?.token).toBe("secret-token");
    expect(await resumed?.vault.loadCache()).toEqual(snapshot);
    // nothing readable was added: the record holds the vault id and an opaque key handle
    expect(bytes(storage.deviceRecords.get("remembered-key"))).not.toContain("secret-token");
  });

  it("deletes a key that is bound to another vault, does not open this one, or is not a key", async () => {
    const storage = memoryStorage();
    await Vault.create(storage, "t", "p", fast);
    const other = memoryStorage();
    await (await Vault.create(other, "t", "p", fast)).remember();
    const foreign = z
      .object({ vault: z.string(), key: z.instanceof(CryptoKey) })
      .parse(other.deviceRecords.get("remembered-key"));
    const meta = z.object({ id: z.string() }).parse(storage.records.get("meta"));
    const extractable = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, [
      "encrypt",
      "decrypt",
    ]);
    for (const stale of [
      foreign,
      { vault: meta.id, key: foreign.key },
      { vault: meta.id, key: extractable },
      { vault: meta.id, key: "raw bytes" },
    ]) {
      storage.deviceRecords.set("remembered-key", stale);
      expect(await Vault.resume(storage)).toBeUndefined();
      expect(storage.deviceRecords.has("remembered-key")).toBe(false);
    }
  });

  it("a passphrase change remembers the new key; the old one no longer opens the vault", async () => {
    const storage = memoryStorage();
    const vault = await Vault.create(storage, "t", "old", fast);
    await vault.remember();
    const old = storage.deviceRecords.get("remembered-key");
    await vault.changePassphrase("old", "new");
    await vault.remember();
    expect((await Vault.resume(storage))?.token).toBe("t");
    storage.deviceRecords.set("remembered-key", old);
    expect(await Vault.resume(storage)).toBeUndefined();
  });

  it("forgetting the vault forgets the key and the stay-unlocked choice", async () => {
    const storage = memoryStorage();
    await writeStayUnlocked(storage, false);
    expect(await readStayUnlocked(storage)).toBe(false);
    await (await Vault.create(storage, "t", "p", fast)).remember();
    await forgetVault(storage);
    expect(storage.deviceRecords.size).toBe(0);
    expect(await readStayUnlocked(storage)).toBe(true);
  });
});

function never(): never {
  throw new Error("fixture has tags");
}
