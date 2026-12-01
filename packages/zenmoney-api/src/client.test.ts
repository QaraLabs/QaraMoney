import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createDiffClient, PartialPushError, splitRequest, verifyPush, ZenMoneyError } from './client.ts'
import type { DiffRequest, DiffResponse } from './types.ts'
import { diffFull } from './fixtures/diff-full.ts'

type Reply = { status: number; body: unknown; headers?: Record<string, string> }

function fakeFetch(replies: Reply[]) {
  const calls: { url: string; init: RequestInit }[] = []
  const fn = (async (url: string, init: RequestInit) => {
    calls.push({ url, init })
    const r = replies.shift()
    if (!r) throw new TypeError('network down')
    return new Response(JSON.stringify(r.body), { status: r.status, headers: r.headers ?? {} })
  }) as unknown as typeof fetch
  return { fn, calls }
}

const noSleep = { waits: [] as number[], sleep(ms: number) { this.waits.push(ms); return Promise.resolve() } }
const pull: DiffRequest = { currentClientTimestamp: 100, serverTimestamp: 0 }

test('sends bearer token and JSON body to /v8/diff/', async () => {
  const { fn, calls } = fakeFetch([{ status: 200, body: { serverTimestamp: 5 } }])
  const res = await createDiffClient({ token: 't0k', fetch: fn }).diff(pull)
  assert.equal(res.serverTimestamp, 5)
  assert.equal(calls[0]?.url, 'https://api.zenmoney.ru/v8/diff/')
  assert.equal((calls[0]?.init.headers as Record<string, string>).Authorization, 'Bearer t0k')
  assert.deepEqual(JSON.parse(String(calls[0]?.init.body)), pull)
})

test('retries 429 honouring Retry-After, then 5xx with backoff', async () => {
  const s = { ...noSleep, waits: [] as number[] }
  const { fn, calls } = fakeFetch([
    { status: 429, body: {}, headers: { 'Retry-After': '7' } },
    { status: 503, body: {} },
    { status: 200, body: { serverTimestamp: 9 } },
  ])
  const res = await createDiffClient({ token: 't', fetch: fn, sleep: s.sleep.bind(s) }).diff(pull)
  assert.equal(res.serverTimestamp, 9)
  assert.equal(calls.length, 3)
  assert.deepEqual(s.waits, [7000, 3000])
})

test('does not retry 400 and exposes the error body', async () => {
  const { fn, calls } = fakeFetch([{ status: 400, body: { error: { code: 'validationError', message: 'bad tag' } } }])
  await assert.rejects(createDiffClient({ token: 't', fetch: fn }).diff(pull), (e: unknown) => e instanceof ZenMoneyError && e.status === 400 && /bad tag/.test(e.message))
  assert.equal(calls.length, 1)
})

test('gives up after the retry budget on network errors', async () => {
  const { fn, calls } = fakeFetch([])
  await assert.rejects(createDiffClient({ token: 't', fetch: fn, retries: 1, sleep: () => Promise.resolve() }).diff(pull), TypeError)
  assert.equal(calls.length, 2)
})

test('splits a big push into chunks under the byte limit, deletions last, and merges responses', async () => {
  const request: DiffRequest = { ...pull, transaction: diffFull.transaction, deletion: diffFull.deletion }
  const chunks = splitRequest(request, 4000)
  assert.ok(chunks.length > 3)
  for (const c of chunks) assert.ok(new TextEncoder().encode(JSON.stringify(c)).length <= 4000)
  assert.deepEqual(chunks.flatMap(c => c.transaction ?? []), diffFull.transaction)
  assert.deepEqual(chunks.at(-1)?.deletion, diffFull.deletion)
  assert.equal(splitRequest(pull, 10).length, 1)
  // referenced rows go first even when the caller lists them after the rows that use them
  const ordered = splitRequest({ ...pull, transaction: diffFull.transaction, reminderMarker: diffFull.reminderMarker, tag: diffFull.tag }, 4000)
  const kinds = ordered.flatMap(c => Object.keys(c).filter(k => Array.isArray((c as Record<string, unknown>)[k])))
  assert.ok(kinds.lastIndexOf('tag') < kinds.indexOf('reminderMarker') && kinds.lastIndexOf('reminderMarker') < kinds.indexOf('transaction'))

  const replies = chunks.map((c, i) => ({ status: 200, body: { serverTimestamp: 10 + i, transaction: c.transaction ?? [] } }))
  const { fn, calls } = fakeFetch(replies)
  const res = await createDiffClient({ token: 't', fetch: fn, chunkBytes: 4000 }).diff(request)
  assert.equal(calls.length, chunks.length)
  assert.equal(res.serverTimestamp, 10 + chunks.length - 1)
  assert.equal(res.transaction?.length, diffFull.transaction.length)

  // a later chunk fails: the accepted chunks' answer and the unsent rows come with the error
  const failing = fakeFetch([{ status: 200, body: { serverTimestamp: 10, transaction: chunks[0]!.transaction ?? [] } }, { status: 400, body: {} }])
  const err = await createDiffClient({ token: 't', fetch: failing.fn, chunkBytes: 4000 }).diff(request).catch((e: unknown) => e)
  assert.ok(err instanceof PartialPushError)
  assert.equal(err.response.serverTimestamp, 10)
  assert.deepEqual(err.response.transaction, chunks[0]!.transaction)
  assert.deepEqual([...(chunks[0]!.transaction ?? []), ...(err.unsent.transaction ?? [])], diffFull.transaction)
  assert.deepEqual(err.unsent.deletion, diffFull.deletion)
})

test('verifyPush reports rows the server dropped or changed', async () => {
  const [a, b, c] = diffFull.transaction
  assert.ok(a && b && c)
  const pulled: DiffResponse = {
    serverTimestamp: 50,
    transaction: [{ ...a, changed: 999 }, { ...b, comment: 'other' }],
    deletion: [{ id: 'gone', object: 'merchant', user: 1, stamp: 1 }],
  }
  const { fn, calls } = fakeFetch([{ status: 200, body: pulled }])
  const problems = await verifyPush(createDiffClient({ token: 't', fetch: fn }), {
    transaction: [a, { ...b, comment: 'mine' }, c],
    deletion: [{ id: 'gone', object: 'merchant', user: 1, stamp: 1 }, { id: 'kept', object: 'merchant', user: 1, stamp: 1 }],
  }, 40)
  assert.equal(JSON.parse(String(calls[0]?.init.body)).serverTimestamp, 39)
  assert.deepEqual(problems, [
    { object: 'transaction', id: b.id, reason: 'mismatch', field: 'comment' },
    { object: 'transaction', id: c.id, reason: 'missing' },
    { object: 'merchant', id: 'kept', reason: 'missing' },
  ])
})
