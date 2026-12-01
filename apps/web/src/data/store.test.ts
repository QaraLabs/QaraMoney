import assert from 'node:assert/strict'
import { test } from 'node:test'
import { diffFull, ids } from '@qaramoney/zenmoney-api/fixtures/diff-full'
import { PartialPushError } from '@qaramoney/zenmoney-api'
import type { DataSource } from './source.ts'
import { fixtureSource } from './source.ts'
import { createStore, type Snapshot } from './store.ts'

test('full sync, then incremental upserts and tombstones; unknown fields survive', async () => {
  const pulls: number[] = []
  const extra = { ...diffFull.merchant[0]!, title: 'Renamed', futureField: 42 }
  const replies = [diffFull, { serverTimestamp: diffFull.serverTimestamp + 10, merchant: [extra], deletion: [{ id: ids.account.wallet, object: 'account', user: 1, stamp: 1 }] }]
  const source: DataSource = { pull: async ts => (pulls.push(ts), structuredClone(replies.shift()!)), push: async () => { throw new Error('no') } }
  let persisted: Snapshot | undefined
  const store = createStore(source, { persist: async s => void (persisted = s) })
  let notified = 0
  store.subscribe(() => notified++)

  await store.sync()
  assert.equal(store.list('account').length, diffFull.account.length)
  assert.equal(store.get('budget').size, diffFull.budget.length) // keyed by tag#date
  const accounts = store.get('account')
  const tags = store.list('tag')

  await store.sync()
  assert.deepEqual(pulls, [0, diffFull.serverTimestamp - 1])
  assert.equal(store.get('account').has(ids.account.wallet), false)
  assert.notEqual(store.get('account'), accounts, 'changed collection gets a new reference')
  assert.equal(store.list('tag'), tags, 'untouched collection keeps its reference')
  assert.deepEqual(store.get('merchant').get(extra.id), extra)
  assert.ok(notified > 0)
  assert.equal(persisted?.serverTimestamp, diffFull.serverTimestamp + 10)

  const copy = createStore(source)
  copy.load(persisted!)
  assert.deepEqual(copy.get('merchant').get(extra.id), extra)
})

test('save applies optimistically with a fresh changed stamp, and rolls back on failure', async () => {
  const base = fixtureSource(diffFull)
  let fail = false
  let seen: unknown
  const store = createStore({ pull: base.pull, push: async (c, ts) => { seen = c; if (fail) throw new Error('offline'); return base.push(c, ts) } })
  await store.sync()
  const t = store.get('transaction').get(diffFull.transaction[4]!.id)!
  const before = Math.floor(Date.now() / 1000)

  await store.save({ transaction: [{ ...t, comment: 'edited' }] })
  const saved = store.get('transaction').get(t.id)!
  assert.equal(saved.comment, 'edited')
  assert.ok(saved.changed >= before)
  assert.equal((seen as { transaction: { changed: number }[] }).transaction[0]?.changed, saved.changed)

  fail = true
  await assert.rejects(store.save({ transaction: [{ ...saved, comment: 'lost' }] }), /offline/)
  assert.equal(store.get('transaction').get(t.id)?.comment, 'edited')
  assert.equal(store.status().error, 'offline')
})

test('a row missing from the push echo was dropped by the server and is rolled back', async () => {
  const base = fixtureSource(diffFull)
  const store = createStore({ pull: base.pull, push: async () => ({ serverTimestamp: diffFull.serverTimestamp + 1 }) })
  await store.sync()
  const t = diffFull.transaction[0]!
  await assert.rejects(store.save({ transaction: [{ ...t, comment: 'dropped' }, { ...t, id: 'new-id' }] }), /did not accept 2/)
  assert.equal(store.get('transaction').get(t.id)?.comment, t.comment)
  assert.equal(store.get('transaction').has('new-id'), false)
})

test('a save during a running sync shows at once and survives the older copy that sync brings back', async () => {
  const base = fixtureSource(diffFull)
  const store = createStore(base)
  await store.sync()
  const t = diffFull.transaction[4]!
  let release!: () => void
  const gate = new Promise<void>(r => (release = r))
  const order: string[] = []
  const slow = createStore({
    pull: async ts => (await gate, order.push('pull'), ts === 0 ? structuredClone(diffFull) : { serverTimestamp: diffFull.serverTimestamp + 1, transaction: [t] }),
    push: async (c, ts) => (order.push('push'), base.push(c, ts)),
  })
  slow.load(store.snapshot())
  const syncing = slow.sync()
  const saving = slow.save({ transaction: [{ ...t, comment: 'now' }] })
  assert.equal(slow.get('transaction').get(t.id)?.comment, 'now', 'visible before the sync finishes')
  release()
  await syncing
  assert.equal(slow.get('transaction').get(t.id)?.comment, 'now', 'the pulled older copy does not win')
  await saving
  assert.deepEqual(order, ['pull', 'push'])
  assert.equal(slow.get('transaction').get(t.id)?.comment, 'now')
})

test('a failed save rolls back to the copy a pull brought meanwhile; no cache write while a save is unanswered', async () => {
  const t = diffFull.transaction[4]!
  const remote = { ...t, comment: 'edited elsewhere', changed: t.changed + 5 }
  let release!: () => void
  const gate = new Promise<void>(r => (release = r))
  let persisted = 0
  const store = createStore(
    {
      pull: async ts => (ts === 0 ? structuredClone(diffFull) : (await gate, { serverTimestamp: diffFull.serverTimestamp + 1, transaction: [remote] })),
      push: async () => Promise.reject(new Error('offline')),
    },
    { persist: async () => void persisted++ },
  )
  await store.sync()
  const syncing = store.sync() // pull in flight, brings the remote edit
  const saving = store.save({ transaction: [{ ...t, comment: 'mine' }] })
  release()
  await syncing
  assert.equal(store.get('transaction').get(t.id)?.comment, 'mine')
  assert.equal(persisted, 1, 'the pull landed while the save was pending: not cached')
  await assert.rejects(saving, /offline/)
  assert.equal(store.get('transaction').get(t.id)?.comment, 'edited elsewhere', 'not the stale pre-save copy')
})

test('changed is stamped past the local copy when that one is not older than now (server clock ahead, same second)', async () => {
  const t = diffFull.transaction[4]!
  const ahead = Math.floor(Date.now() / 1000) + 30
  let sent: { changed: number } | undefined
  const store = createStore({ pull: async () => structuredClone({ ...diffFull, transaction: [{ ...t, changed: ahead }] }), push: async c => ((sent = c.transaction![0]), { ...structuredClone(c), serverTimestamp: 1 }) })
  await store.sync()
  await store.save({ transaction: [{ ...t, comment: 'x' }] })
  assert.equal(sent?.changed, ahead + 1)
})

test('a split push that fails midway keeps the accepted chunk and rolls back only the unsent rows', async () => {
  const [a, b] = [diffFull.transaction[4]!, diffFull.transaction[5]!]
  const base = fixtureSource(diffFull)
  const store = createStore({
    pull: base.pull,
    push: async c => {
      const [sent, unsent] = c.transaction!
      throw new PartialPushError({ serverTimestamp: diffFull.serverTimestamp + 1, transaction: [sent!] }, { transaction: [unsent!], deletion: c.deletion! }, new Error('offline'))
    },
  })
  await store.sync()
  const m = diffFull.merchant[0]!
  await assert.rejects(store.save({ transaction: [{ ...a, comment: 'kept' }, { ...b, comment: 'unsent' }], deletion: [{ id: m.id, object: 'merchant', user: 1, stamp: 0 }] }), /offline/)
  assert.equal(store.get('transaction').get(a.id)?.comment, 'kept')
  assert.equal(store.get('transaction').get(b.id)?.comment, b.comment)
  assert.ok(store.get('merchant').has(m.id), 'an unsent deletion is undone')
  assert.equal(store.status().error, 'offline')
})

test('deleting a category drops its budgets at once and brings them back if the push fails', async () => {
  const base = fixtureSource(diffFull)
  let fail = true
  const store = createStore({ pull: base.pull, push: async (c, ts) => (fail ? Promise.reject(new Error('offline')) : base.push(c, ts)) })
  await store.sync()
  const tag = diffFull.budget.find(b => b.tag)!.tag!
  const budgets = () => store.list('budget').filter(b => b.tag === tag).length
  const count = budgets()
  assert.ok(count > 0)
  const deletion = [{ id: tag, object: 'tag', user: 1, stamp: 0 }]
  await assert.rejects(store.save({ deletion }), /offline/)
  assert.equal(budgets(), count)
  fail = false
  await store.save({ deletion })
  assert.equal(budgets(), 0)
  assert.equal(store.list('budget').length, diffFull.budget.length - count)
})

test('two stores (tabs) never talk to the server at the same time', { skip: !globalThis.navigator?.locks && 'no Web Locks' }, async () => {
  let release!: () => void
  const gate = new Promise<void>(r => (release = r))
  const order: string[] = []
  const a = createStore({ pull: async () => (order.push('a start'), await gate, order.push('a end'), structuredClone(diffFull)), push: async () => { throw new Error('no') } })
  const b = createStore({ pull: async () => (order.push('b'), structuredClone(diffFull)), push: async () => { throw new Error('no') } })
  const first = a.sync()
  await new Promise(r => setTimeout(r, 10))
  const second = b.sync()
  await new Promise(r => setTimeout(r, 10))
  release()
  await Promise.all([first, second])
  assert.deepEqual(order, ['a start', 'a end', 'b'])
})

test('two unsent edits of one row: the first fails, the second stays shown and rolls back to the server copy', async () => {
  const t = diffFull.transaction[4]!
  const base = fixtureSource(diffFull)
  for (const secondFails of [false, true]) {
    let calls = 0
    const store = createStore({ pull: base.pull, push: async (c, ts) => (calls++ === 0 || secondFails ? Promise.reject(new Error('offline')) : base.push(c, ts)) })
    await store.sync()
    const first = store.save({ transaction: [{ ...t, comment: 'first' }] })
    const second = store.save({ transaction: [{ ...t, comment: 'second' }] })
    await assert.rejects(first, /offline/)
    assert.equal(store.get('transaction').get(t.id)?.comment, 'second', 'the later edit is not lost')
    if (secondFails) await assert.rejects(second, /offline/)
    else await second
    assert.equal(store.get('transaction').get(t.id)?.comment, secondFails ? t.comment : 'second')
  }
})
