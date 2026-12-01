// Encrypted local storage for the ZenMoney token and the synced data cache.
//
// Threat model: protects data at rest (a copied browser profile, disk image, or someone opening devtools on an
// unlocked machine after the tab was closed). The key is derived from a passphrase (PBKDF2-SHA-256 -> AES-GCM-256),
// is non-extractable and lives only in memory; nothing decryptable is written to disk.
// It does NOT protect against XSS, a malicious browser extension, or malware on the machine while the app is
// unlocked: those run with the page's privileges and can read the token from memory. A weak passphrase can be
// brute-forced offline from the stored salt and ciphertext.

const ITERATIONS = 600_000
const DB_NAME = 'qaramoney'
const KV = 'kv'

export interface Sealed {
  iv: Uint8Array<ArrayBuffer>
  data: ArrayBuffer
}

interface VaultRecord {
  salt: Uint8Array<ArrayBuffer>
  iterations: number
  token: Sealed
}

export class WrongPassphraseError extends Error {
  constructor() {
    super('Wrong passphrase')
  }
}

export async function deriveKey(passphrase: string, salt: Uint8Array<ArrayBuffer>, iterations = ITERATIONS): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, material, { name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt',
  ])
}

export async function seal(key: CryptoKey, value: unknown): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(value)))
  return { iv, data }
}

/** Throws WrongPassphraseError when the key does not match (GCM authentication fails). */
export async function open<T>(key: CryptoKey, sealed: Sealed): Promise<T> {
  try {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: sealed.iv }, key, sealed.data)
    return JSON.parse(new TextDecoder().decode(plain)) as T
  } catch {
    throw new WrongPassphraseError()
  }
}

// ---- IndexedDB key-value store ----

function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(KV)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function kv<T>(mode: IDBTransactionMode, op: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const conn = await db()
  try {
    return await new Promise<T>((resolve, reject) => {
      const req = op(conn.transaction(KV, mode).objectStore(KV))
      req.onsuccess = () => resolve(req.result as T)
      req.onerror = () => reject(req.error)
    })
  } finally {
    conn.close()
  }
}

export const hasVault = async () => (await kv<VaultRecord | undefined>('readonly', s => s.get('vault'))) !== undefined

/** Encrypts the token under a new random salt and stores it. Returns the key for the cache. */
export async function createVault(token: string, passphrase: string): Promise<CryptoKey> {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const key = await deriveKey(passphrase, salt)
  const record: VaultRecord = { salt, iterations: ITERATIONS, token: await seal(key, token) }
  await kv('readwrite', s => s.put(record, 'vault'))
  return key
}

export async function unlockVault(passphrase: string): Promise<{ key: CryptoKey; token: string }> {
  const record = await kv<VaultRecord | undefined>('readonly', s => s.get('vault'))
  if (!record) throw new Error('No vault')
  const key = await deriveKey(passphrase, record.salt, record.iterations)
  return { key, token: await open<string>(key, record.token) }
}

export async function saveCache(key: CryptoKey, value: unknown): Promise<void> {
  const sealed = await seal(key, value)
  await kv('readwrite', s => s.put(sealed, 'cache'))
}

export async function loadCache<T>(key: CryptoKey): Promise<T | undefined> {
  const sealed = await kv<Sealed | undefined>('readonly', s => s.get('cache'))
  return sealed ? open<T>(key, sealed) : undefined
}

/**
 * Re-encrypts the token and the cache under a new passphrase (new salt). The caller must reload afterwards: the running
 * store still persists with the old key, and the unlock screen drops a cache it cannot open.
 */
export async function changePassphrase(current: string, next: string): Promise<void> {
  const { key, token } = await unlockVault(current)
  const cache = await loadCache<unknown>(key).catch(() => undefined)
  const newKey = await createVault(token, next)
  if (cache !== undefined) await saveCache(newKey, cache)
}

/** Deletes the token and all cached data. */
export function forgetAll(): Promise<void> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.deleteDatabase(DB_NAME)
    req.onsuccess = () => resolve()
    req.onerror = () => reject(req.error)
    // another tab holds the db open; the delete completes when it closes
    req.onblocked = () => resolve()
  })
}
