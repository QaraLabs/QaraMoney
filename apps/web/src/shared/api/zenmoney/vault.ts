// Encrypted local storage for the ZenMoney token and the synced replica.
//
// The key is derived from a passphrase (PBKDF2-SHA-256, per-vault random salt, iteration count stored with it ->
// AES-GCM-256) and is non-extractable: no code, ours included, can read its bytes. Every record is sealed with a
// fresh random 96-bit IV and bound to its record name and vault id as additional data, so records cannot be swapped
// between slots or vaults unnoticed.
//
// Threat model, with "stay unlocked on this device" on (the default): the derived key itself, as a non-extractable
// CryptoKey object, is kept in this browser's IndexedDB next to the vault, so a reload opens the app without the
// passphrase. Anyone who can open this browser profile, or copy it and open the copy in the same browser, can then
// open the app and see the data without the passphrase: the key cannot be exported as bytes, but the browser lets the
// page use it. What stays protected is the data at rest against someone reading the IndexedDB files without the
// browser (a disk image, a backup of the files): those hold only ciphertext and an opaque key handle. Turning the
// setting off deletes the remembered key and restores the passphrase on every open; locking deletes it too.
// With the setting off, the key lives only in memory and nothing decryptable is written to disk.
// Neither mode protects against XSS, a malicious browser extension, or malware on the machine while the app is
// open: those run with the page's privileges and can read the token from memory. A weak passphrase can be
// brute-forced offline from the stored salt and ciphertext.
//
// Only the async Web Crypto API is used. Storage sits behind VaultStorage: IndexedDB in the browser, a Map in tests.
import { z } from "zod";

import type { Snapshot } from "./replica";
import { ENTITY_NAMES, rowParsers, type Entities, type EntityName } from "./schema";

/** Collections seen through one generic name, so `out[name]` keeps the row type of `K`. */
type Collections<K extends EntityName> = { [P in K]?: readonly Entities[P][] };

export const PBKDF2_ITERATIONS = 600_000;

/** Records of a vault: 'meta', 'cursor', and one 'collection:<name>' per synced collection. */
export interface VaultStorage {
  read(key: string): Promise<unknown>;
  readAll(): Promise<ReadonlyMap<string, unknown>>;
  /**
   * Writes `records` in one atomic transaction: all of them or none. With `replace`, every other record is deleted
   * in the same transaction. With `guard`, the transaction first reads `guard.key` and writes nothing (resolving
   * false) unless `guard.accept` returns true for it.
   */
  commit(
    records: ReadonlyMap<string, unknown>,
    options?: {
      replace?: boolean;
      guard?: { key: string; accept: (value: unknown) => boolean };
    },
  ): Promise<boolean>;
  /** Deletes every record, the device records too, and the database itself. */
  destroy(): Promise<void>;
  /**
   * Records of this device kept beside the vault and never touched by `commit`, even with `replace`: the remembered
   * key and the stay-unlocked choice. Values are stored by structured clone, so a CryptoKey survives as itself.
   */
  readonly device: {
    get(key: string): Promise<unknown>;
    set(key: string, value: unknown): Promise<void>;
    delete(key: string): Promise<void>;
  };
}

export class WrongPassphraseError extends Error {
  constructor() {
    super("Wrong passphrase");
    this.name = "WrongPassphraseError";
  }
}

export class NoVaultError extends Error {
  constructor() {
    super("No vault on this device");
    this.name = "NoVaultError";
  }
}

/** The vault was replaced or forgotten (in another tab) since this one unlocked it. Nothing was written. */
export class VaultChangedError extends Error {
  constructor() {
    super("The vault changed since it was unlocked");
    this.name = "VaultChangedError";
  }
}

const sealedSchema = z.object({ iv: z.instanceof(ArrayBuffer), data: z.instanceof(ArrayBuffer) });
type Sealed = z.infer<typeof sealedSchema>;

const metaSchema = z.object({
  version: z.literal(1),
  /** Changes whenever the key changes; guards writes from tabs that still hold an old key. */
  id: z.string(),
  salt: z.instanceof(ArrayBuffer),
  iterations: z.number().int().positive(),
  token: sealedSchema,
});
type Meta = z.infer<typeof metaSchema>;

const META = "meta";
const CURSOR = "cursor";
const collectionKey = (name: EntityName) => `collection:${name}`;

const encoder = new TextEncoder();

async function deriveKey(passphrase: string, salt: ArrayBuffer, iterations: number) {
  const material = await crypto.subtle.importKey(
    "raw",
    encoder.encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

const additionalData = (vaultId: string, record: string) => encoder.encode(`${vaultId}:${record}`);

async function seal(
  key: CryptoKey,
  vaultId: string,
  record: string,
  value: unknown,
): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(12)).buffer;
  const data = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: additionalData(vaultId, record) },
    key,
    encoder.encode(JSON.stringify(value)),
  );
  return { iv, data };
}

/** Throws when the key does not match or the record was altered (GCM authentication fails). */
async function open(
  key: CryptoKey,
  vaultId: string,
  record: string,
  sealed: Sealed,
): Promise<unknown> {
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: sealed.iv, additionalData: additionalData(vaultId, record) },
    key,
    sealed.data,
  );
  return JSON.parse(new TextDecoder().decode(plain));
}

async function newMeta(
  token: string,
  passphrase: string,
  iterations: number,
): Promise<{ meta: Meta; key: CryptoKey }> {
  const salt = crypto.getRandomValues(new Uint8Array(16)).buffer;
  const id = crypto.randomUUID();
  const key = await deriveKey(passphrase, salt, iterations);
  return {
    meta: { version: 1, id, salt, iterations, token: await seal(key, id, META, token) },
    key,
  };
}

async function readMeta(storage: VaultStorage): Promise<Meta | undefined> {
  const parsed = metaSchema.safeParse(await storage.read(META));
  return parsed.success ? parsed.data : undefined;
}

/** Derives the key from the stored salt and proves it by opening the token. */
async function openMeta(
  meta: Meta,
  passphrase: string,
): Promise<{ key: CryptoKey; token: string }> {
  const key = await deriveKey(passphrase, meta.salt, meta.iterations);
  let token: unknown;
  try {
    token = await open(key, meta.id, META, meta.token);
  } catch {
    throw new WrongPassphraseError();
  }
  if (typeof token !== "string") throw new WrongPassphraseError();
  return { key, token };
}

const cursorSchema = z.number().int().nonnegative();

/** Rows validated between two yields: a few milliseconds of work even on a slow phone. */
const PARSE_BATCH = 2000;

/** Lets the page handle input and paint before the next piece of work. */
const yieldToPage = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

// ---- device records ----

const REMEMBERED_KEY = "remembered-key";
const STAY_UNLOCKED = "stay-unlocked";

/** The derived key, bound to the vault id it opens. Only ever a non-extractable CryptoKey, never bytes. */
const rememberedSchema = z.object({
  vault: z.string(),
  key: z.custom<CryptoKey>(
    (value) => typeof CryptoKey !== "undefined" && value instanceof CryptoKey && !value.extractable,
  ),
});

/** Deletes the remembered key: the next open of the app asks for the passphrase. */
export const forgetRememberedKey = (storage: VaultStorage): Promise<void> =>
  storage.device.delete(REMEMBERED_KEY);

/** "Stay unlocked on this device": on unless turned off. */
export async function readStayUnlocked(storage: VaultStorage): Promise<boolean> {
  return z
    .boolean()
    .catch(true)
    .parse(await storage.device.get(STAY_UNLOCKED));
}

export const writeStayUnlocked = (storage: VaultStorage, value: boolean): Promise<void> =>
  storage.device.set(STAY_UNLOCKED, value);

export class Vault {
  // Writes and the passphrase change run one at a time, so a cache write never lands with a stale key.
  private queue: Promise<unknown> = Promise.resolve();

  private constructor(
    private readonly storage: VaultStorage,
    private meta: Meta,
    private key: CryptoKey,
  ) {}

  static async exists(storage: VaultStorage): Promise<boolean> {
    return (await readMeta(storage)) !== undefined;
  }

  /** Seals the token under a new passphrase and replaces whatever this device stored before. */
  static async create(
    storage: VaultStorage,
    token: string,
    passphrase: string,
    { iterations = PBKDF2_ITERATIONS }: { iterations?: number } = {},
  ): Promise<Vault> {
    const { meta, key } = await newMeta(token, passphrase, iterations);
    await storage.commit(new Map([[META, meta]]), { replace: true });
    return new Vault(storage, meta, key);
  }

  static async unlock(
    storage: VaultStorage,
    passphrase: string,
  ): Promise<{ vault: Vault; token: string }> {
    const meta = await readMeta(storage);
    if (!meta) throw new NoVaultError();
    const { key, token } = await openMeta(meta, passphrase);
    return { vault: new Vault(storage, meta, key), token };
  }

  /**
   * Opens the vault with the key remembered on this device, without the passphrase. Undefined when there is none, or
   * when it is bound to another vault id or no longer opens the token; such a stale key is deleted.
   */
  static async resume(storage: VaultStorage): Promise<{ vault: Vault; token: string } | undefined> {
    const stored = await storage.device.get(REMEMBERED_KEY);
    if (stored === undefined) return undefined;
    const remembered = rememberedSchema.safeParse(stored);
    const meta = await readMeta(storage);
    if (remembered.success && meta && remembered.data.vault === meta.id) {
      const { key } = remembered.data;
      const token = await open(key, meta.id, META, meta.token).catch(() => undefined);
      if (typeof token === "string") return { vault: new Vault(storage, meta, key), token };
    }
    await forgetRememberedKey(storage);
    return undefined;
  }

  /** Keeps this vault's key on the device (see the threat model above) so a reload opens it without the passphrase. */
  remember(): Promise<void> {
    // queued after a passphrase change, so the key stored is the current one
    return this.serial(() =>
      this.storage.device.set(REMEMBERED_KEY, { vault: this.meta.id, key: this.key }),
    );
  }

  private serial<T>(job: () => Promise<T>): Promise<T> {
    const run = this.queue.then(job);
    this.queue = run.catch(() => {});
    return run;
  }

  private guard() {
    const id = this.meta.id;
    return { key: META, accept: (value: unknown) => metaSchema.safeParse(value).data?.id === id };
  }

  /**
   * The cached replica, or undefined when there is none or any part of it cannot be opened or no longer matches the
   * schemas (written by an older version): a partial cache would leave the cursor ahead of missing rows, so it is all
   * or nothing and a full sync rebuilds it.
   *
   * Every row is validated again, though only this code wrote it from rows already validated at the network: it costs
   * about 20 ms per 30 000 transactions (80 ms on a 4x slower CPU), and it is what catches rows written under older
   * schemas, with no version to keep in step by hand. The work yields to the page between collections and between
   * batches of rows, so a large cache never blocks input for long.
   */
  async loadCache(): Promise<Snapshot | undefined> {
    const records = await this.storage.readAll();
    const { id } = this.meta;
    try {
      const sealedCursor = sealedSchema.safeParse(records.get(CURSOR));
      if (!sealedCursor.success) return undefined;
      const cursor = cursorSchema.parse(await open(this.key, id, CURSOR, sealedCursor.data));
      const collections: Collections<EntityName> = {};
      for (const name of ENTITY_NAMES) {
        const record = records.get(collectionKey(name));
        if (record !== undefined) await this.openCollection(collections, name, record);
      }
      return { cursor, collections };
    } catch {
      return undefined;
    }
  }

  private async openCollection<K extends EntityName>(
    out: Collections<K>,
    name: K,
    record: unknown,
  ): Promise<void> {
    const sealed = sealedSchema.parse(record);
    const value = await open(this.key, this.meta.id, collectionKey(name), sealed);
    const raw = z.array(z.unknown()).parse(value);
    const rows: Entities[K][] = [];
    for (let start = 0; start < raw.length; start += PARSE_BATCH) {
      if (start > 0) await yieldToPage();
      for (const row of raw.slice(start, start + PARSE_BATCH)) rows.push(rowParsers[name](row));
    }
    out[name] = rows;
  }

  /** Seals the changed collections and the cursor and writes them in one transaction. */
  writeCache(changes: Snapshot): Promise<void> {
    return this.serial(async () => {
      const { id } = this.meta;
      const records = new Map<string, unknown>([
        [CURSOR, await seal(this.key, id, CURSOR, changes.cursor)],
      ]);
      for (const name of ENTITY_NAMES) {
        const rows = changes.collections[name];
        if (rows)
          records.set(collectionKey(name), await seal(this.key, id, collectionKey(name), rows));
      }
      if (!(await this.storage.commit(records, { guard: this.guard() })))
        throw new VaultChangedError();
    });
  }

  /** Re-seals the token and every cached record under a new passphrase (new salt and id), atomically. */
  changePassphrase(current: string, next: string): Promise<void> {
    return this.serial(async () => {
      const { token } = await openMeta(this.meta, current);
      const records = await this.storage.readAll();
      const { meta, key } = await newMeta(token, next, this.meta.iterations);
      const resealed = new Map<string, unknown>([[META, meta]]);
      for (const [record, value] of records) {
        if (record === META) continue;
        const sealed = sealedSchema.safeParse(value);
        // an unreadable record is dropped; loadCache treats a missing cursor as no cache
        if (!sealed.success) continue;
        const plain = await open(this.key, this.meta.id, record, sealed.data).catch(
          () => undefined,
        );
        if (plain !== undefined) resealed.set(record, await seal(key, meta.id, record, plain));
      }
      if (!(await this.storage.commit(resealed, { replace: true, guard: this.guard() }))) {
        throw new VaultChangedError();
      }
      this.meta = meta;
      this.key = key;
    });
  }
}

/** Deletes the token and all cached data from this device. */
export const forgetVault = (storage: VaultStorage): Promise<void> => storage.destroy();

// ---- storage ----

/** In-memory storage with the same cloning and atomicity as IndexedDB. Used by tests. */
export function memoryStorage(): VaultStorage & {
  readonly records: Map<string, unknown>;
  readonly deviceRecords: Map<string, unknown>;
} {
  const records = new Map<string, unknown>();
  const deviceRecords = new Map<string, unknown>();
  return {
    records,
    deviceRecords,
    device: {
      // structured clone, as IndexedDB does: a CryptoKey comes back as a CryptoKey
      get: async (key) => structuredClone(deviceRecords.get(key)),
      set: async (key, value) => void deviceRecords.set(key, structuredClone(value)),
      delete: async (key) => void deviceRecords.delete(key),
    },
    read: async (key) => structuredClone(records.get(key)),
    readAll: async () => new Map([...records].map(([k, v]) => [k, structuredClone(v)])),
    async commit(next, options = {}) {
      if (options.guard && !options.guard.accept(structuredClone(records.get(options.guard.key)))) {
        return false;
      }
      const cloned = [...next].map(([k, v]): [string, unknown] => [k, structuredClone(v)]);
      if (options.replace) records.clear();
      for (const [k, v] of cloned) records.set(k, v);
      return true;
    },
    destroy: async () => {
      records.clear();
      deviceRecords.clear();
    },
  };
}

const STORE = "vault";
const DEVICE_STORE = "device";

/** IndexedDB storage. A connection is opened per operation and closed after, so deleting from another tab is never blocked. */
export function indexedDbStorage(name = "qaramoney"): VaultStorage {
  const connect = () =>
    new Promise<IDBDatabase>((resolve, reject) => {
      // version 2 added the device store; a version 1 database keeps its vault store
      const req = indexedDB.open(name, 2);
      req.onupgradeneeded = () => {
        for (const store of [STORE, DEVICE_STORE]) {
          if (!req.result.objectStoreNames.contains(store)) req.result.createObjectStore(store);
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => db.close();
        resolve(db);
      };
      req.onerror = () => reject(req.error);
    });

  async function transact<T>(
    mode: IDBTransactionMode,
    body: (store: IDBObjectStore, tx: IDBTransaction) => () => T,
    storeName = STORE,
  ): Promise<T> {
    const db = await connect();
    try {
      return await new Promise<T>((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const result = body(tx.objectStore(storeName), tx);
        tx.oncomplete = () => resolve(result());
        tx.onabort = () =>
          reject(tx.error ?? new DOMException("Transaction aborted", "AbortError"));
      });
    } finally {
      db.close();
    }
  }

  return {
    device: {
      get: (key) =>
        transact(
          "readonly",
          (store) => {
            const req = store.get(key);
            return (): unknown => req.result;
          },
          DEVICE_STORE,
        ),
      // IndexedDB stores by structured clone, so a CryptoKey is kept as the key object, not as bytes
      set: (key, value) =>
        transact(
          "readwrite",
          (store) => {
            store.put(value, key);
            return () => undefined;
          },
          DEVICE_STORE,
        ),
      delete: (key) =>
        transact(
          "readwrite",
          (store) => {
            store.delete(key);
            return () => undefined;
          },
          DEVICE_STORE,
        ),
    },
    read: (key) =>
      transact("readonly", (store) => {
        const req = store.get(key);
        return (): unknown => req.result;
      }),
    readAll: () =>
      transact("readonly", (store) => {
        const keys = store.getAllKeys();
        const values = store.getAll();
        // every key this module writes is a string
        return () =>
          new Map(
            keys.result.flatMap((k, i): [string, unknown][] =>
              typeof k === "string" ? [[k, values.result[i]]] : [],
            ),
          );
      }),
    async commit(records, options = {}) {
      let refused = false;
      try {
        await transact("readwrite", (store, tx) => {
          const write = () => {
            if (options.replace) store.clear();
            for (const [key, value] of records) store.put(value, key);
          };
          const { guard } = options;
          if (guard) {
            const req = store.get(guard.key);
            req.onsuccess = () => {
              if (guard.accept(req.result)) write();
              else {
                refused = true;
                tx.abort();
              }
            };
          } else write();
          return () => undefined;
        });
      } catch (error) {
        if (refused) return false;
        throw error;
      }
      return true;
    },
    destroy: () =>
      new Promise<void>((resolve, reject) => {
        const req = indexedDB.deleteDatabase(name);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
        // another tab holds a connection; it closes on `versionchange` and the delete completes then
        req.onblocked = () => resolve();
      }),
  };
}
