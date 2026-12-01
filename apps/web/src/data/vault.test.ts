import assert from 'node:assert/strict'
import { test } from 'node:test'
import { deriveKey, open, seal, WrongPassphraseError } from './vault.ts'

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
