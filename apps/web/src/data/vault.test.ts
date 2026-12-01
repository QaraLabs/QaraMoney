import assert from 'node:assert/strict'
import { test } from 'node:test'
import { changePassphrase, createVault, deriveKey, loadCache, open, saveCache, seal, unlockVault, WrongPassphraseError } from './vault.ts'

// Node has no IndexedDB: the few calls the vault makes, over a Map (values cloned like the real store does)
const kv = new Map<string, unknown>()
const request = (result: unknown) => {
  const req = { result, onsuccess: null as null | (() => void) }
  queueMicrotask(() => req.onsuccess?.())
  return req
}
const objectStore = { get: (k: string) => request(structuredClone(kv.get(k))), put: (v: unknown, k: string) => (kv.set(k, structuredClone(v)), request(k)) }
globalThis.indexedDB = { open: () => request({ close() {}, transaction: () => ({ objectStore: () => objectStore }) }) } as unknown as IDBFactory

test('changePassphrase re-encrypts the token and the cache; the old passphrase stops working', async () => {
  await saveCache(await createVault('tok', 'old passphrase'), { rows: [1] })
  await assert.rejects(changePassphrase('wrong passphrase', 'new passphrase'), WrongPassphraseError)
  await changePassphrase('old passphrase', 'new passphrase')
  const { key, token } = await unlockVault('new passphrase')
  assert.equal(token, 'tok')
  assert.deepEqual(await loadCache(key), { rows: [1] })
  await assert.rejects(unlockVault('old passphrase'), WrongPassphraseError)
})

test('seal/open round trip; wrong passphrase is rejected', async () => {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const key = await deriveKey('correct horse', salt, 1000)
  const sealed = await seal(key, { token: 'secret', n: [1, 2] })
  assert.ok(!new TextDecoder().decode(sealed.data).includes('secret'))
  assert.deepEqual(await open(key, sealed), { token: 'secret', n: [1, 2] })
  await assert.rejects(open(await deriveKey('wrong', salt, 1000), sealed), WrongPassphraseError)
  const again = await seal(key, 'x')
  assert.notDeepEqual(again.iv, sealed.iv)
})
