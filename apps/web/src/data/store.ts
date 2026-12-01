// In-memory normalized copy of the ZenMoney data: collection -> key -> raw object (unknown fields kept, so
// objects can be sent back whole). Collections are replaced, never mutated, so React can compare references.
import { entityKey, PartialPushError, type DiffEntities, type DiffPayload, type DiffResponse, type EntityName, type UnixSeconds } from '@qaramoney/zenmoney-api'
import type { DataSource } from './source.ts'

export interface SyncStatus {
  syncing: boolean
  /** ms since epoch of the last successful sync or save. */
  lastSync: number | null
  error: string | null
}

/** What the encrypted cache stores. */
export interface Snapshot {
  serverTimestamp: UnixSeconds
  data: Record<string, unknown[]>
}

type Row = Record<string, unknown>
type Collection = ReadonlyMap<string, Row>

export interface Store {
  get<K extends EntityName>(name: K): ReadonlyMap<string, DiffEntities[K]>
  list<K extends EntityName>(name: K): readonly DiffEntities[K][]
  status(): SyncStatus
  /** Called after any change to data or status. */
  subscribe(listener: () => void): () => void
  /** Pulls changes since the cursor (full sync when there is none). Concurrent calls share one run. */
  sync(): Promise<void>
  /**
   * Stamps `changed` with now (or the local copy's + 1 if that is not older), deletion `stamp` with now, applies locally at once, then pushes (after any running sync)
   * and applies the server's answer. Rows are whole objects. On failure the local change is rolled back and the error rethrown.
   */
  save(changes: DiffPayload): Promise<void>
  load(snapshot: Snapshot): void
  snapshot(): Snapshot
}

const EMPTY: Collection = new Map()

/** Across tabs too: one tab pulls or pushes at a time, the others wait their turn (no Web Locks: this tab only). */
const exclusive = <T,>(job: () => Promise<T>): Promise<T> => (globalThis.navigator?.locks ? navigator.locks.request('qaramoney-sync', job) : job())

export function createStore(source: DataSource, options: { persist?: (snapshot: Snapshot) => Promise<void> } = {}): Store {
  let collections: Record<string, Collection> = {}
  const lists: Record<string, readonly Row[]> = {}
  let cursor: UnixSeconds = 0
  let status: SyncStatus = { syncing: false, lastSync: null, error: null }
  const listeners = new Set<() => void>()
  const emit = () => listeners.forEach(l => l())
  const setStatus = (patch: Partial<SyncStatus>) => {
    status = { ...status, ...patch }
    emit()
  }

  /** Upserts rows and removes tombstones. Returns true if anything changed. */
  function apply(diff: DiffPayload | Record<string, unknown>): boolean {
    const next = { ...collections }
    const touched = new Map<string, Map<string, Row>>()
    const writable = (name: string) => {
      let m = touched.get(name)
      if (!m) touched.set(name, (m = new Map(next[name] ?? EMPTY)))
      return m
    }
    for (const [name, rows] of Object.entries(diff)) {
      if (name === 'deletion' || !Array.isArray(rows)) continue
      for (const row of rows as Row[]) {
        const key = entityKey(name, row)
        const old = (touched.get(name) ?? next[name])?.get(key)
        if (old && JSON.stringify(old) === JSON.stringify(row)) continue
        writable(name).set(key, row)
      }
    }
    for (const d of (diff as DiffPayload).deletion ?? []) {
      if ((touched.get(d.object) ?? next[d.object])?.has(d.id)) writable(d.object).delete(d.id)
      // a deleted category's budgets are dead; ZenMoney only drops them on a later full sync
      if (d.object === 'tag') for (const [key, b] of touched.get('budget') ?? next.budget ?? EMPTY) if (b.tag === d.id) writable('budget').delete(key)
    }
    if (touched.size === 0) return false
    for (const [name, m] of touched) {
      next[name] = m
      delete lists[name]
    }
    collections = next
    return true
  }

  // Network work is serialized so a push never interleaves with a pull and the cursor moves in order.
  let queue: Promise<unknown> = Promise.resolve()
  const enqueue = <T,>(job: () => Promise<T>): Promise<T> => {
    const run = queue.then(() => exclusive(job))
    queue = run.catch(() => {})
    return run
  }
  // The read boundary is exclusive and same-second writes can be missed, so re-read one second.
  const readFrom = () => (cursor > 0 ? cursor - 1 : 0)

  // Saves applied locally but not yet answered by the server, with the pre-save copy of each row (`name\0key`) for a
  // rollback. A pull that lands meanwhile may carry older copies of those rows, so they are re-applied on top of every
  // server answer until their own push is answered; the server copy it brings becomes the rollback copy.
  const pending = new Map<Record<string, unknown[]>, Map<string, Row | undefined>>()

  async function received(res: DiffResponse, changedLocally: boolean) {
    let changed = apply(res) || changedLocally
    for (const [p, before] of pending) {
      for (const [name, rows] of Object.entries(res)) {
        if (name === 'deletion' || !Array.isArray(rows)) continue
        for (const row of rows as unknown as Row[]) if (before.has(`${name}\0${entityKey(name, row)}`)) before.set(`${name}\0${entityKey(name, row)}`, row)
      }
      for (const d of res.deletion ?? []) if (before.has(`${d.object}\0${d.id}`)) before.set(`${d.object}\0${d.id}`, undefined)
      changed = apply(p) || changed
    }
    cursor = res.serverTimestamp
    setStatus({ syncing: false, lastSync: Date.now(), error: null })
    // not while saves are unanswered: the cache would keep edits the server may never get (tab closed mid-push)
    if (changed && pending.size === 0 && options.persist) await options.persist(snapshot()).catch(e => console.error('cache write failed', e))
  }

  function snapshot(): Snapshot {
    const data: Record<string, unknown[]> = {}
    for (const [name, m] of Object.entries(collections)) data[name] = [...m.values()]
    return { serverTimestamp: cursor, data }
  }

  let running: Promise<void> | null = null

  const store: Store = {
    get: name => (collections[name] ?? EMPTY) as ReadonlyMap<string, never>,
    list: name => (lists[name] ??= [...(collections[name] ?? EMPTY).values()]) as readonly never[],
    status: () => status,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    sync() {
      running ??= enqueue(async () => {
        setStatus({ syncing: true })
        try {
          await received(await source.pull(readFrom()), false)
        } catch (e) {
          setStatus({ syncing: false, error: e instanceof Error ? e.message : String(e) })
          throw e
        }
      }).finally(() => (running = null))
      return running
    },
    save(changes) {
      const now = Math.floor(Date.now() / 1000)
      const stamped: Record<string, unknown[]> = {}
      for (const [name, rows] of Object.entries(changes) as unknown as [string, Row[]][]) {
        // the server drops a write whose `changed` is not newer than its own (same second, or its clock ahead of ours)
        const changedOf = (r: Row) => Math.max(now, Number(collections[name]?.get(entityKey(name, r))?.changed ?? 0) + 1)
        stamped[name] = rows.map(r => (name === 'deletion' ? { ...r, stamp: now } : { ...r, changed: changedOf(r) }))
      }
      // a category deletion also drops its budgets locally (see apply), so they roll back with it
      const budgetsOf = (tag: string) => [...(collections.budget ?? EMPTY)].filter(([, b]) => b.tag === tag).map(([key]): [string, string] => ['budget', key])
      const rowKeys = Object.entries(stamped).flatMap(([name, rows]) =>
        name === 'deletion'
          ? (rows as { id: string; object: string }[]).flatMap((d): [string, string][] => [[d.object, d.id], ...(d.object === 'tag' ? budgetsOf(d.id) : [])])
          : (rows as Row[]).map((r): [string, string] => [name, entityKey(name, r)]),
      )
      const before = new Map(rowKeys.map(([name, key]) => [`${name}\0${key}`, collections[name]?.get(key)]))
      // optimistic: visible at once, even while a sync is in flight; the push itself waits its turn
      apply(stamped)
      pending.set(stamped, before)
      emit()
      /**
       * Puts rows back as they were before this save (or as a pull meanwhile brought them). Later unanswered saves of
       * the same rows stay on top, and would themselves roll back to that copy, not to this rejected one.
       */
      const restore = (keys: [string, string][]) => {
        const next = { ...collections }
        for (const [name, key] of keys) {
          const k = `${name}\0${key}`
          const m = new Map(next[name] ?? EMPTY)
          const old = before.get(k)
          if (old) m.set(key, old)
          else m.delete(key)
          next[name] = m
          delete lists[name]
          for (const later of pending.values()) if (later.has(k)) later.set(k, old)
        }
        collections = next
        for (const later of pending.keys()) apply(later)
      }
      return enqueue(async () => {
        setStatus({ syncing: true })
        let res: DiffResponse
        let partial: PartialPushError | undefined
        try {
          res = await source.push(stamped as DiffPayload, readFrom())
        } catch (e) {
          pending.delete(stamped)
          if (!(e instanceof PartialPushError)) {
            restore(rowKeys)
            setStatus({ syncing: false, error: e instanceof Error ? e.message : String(e) })
            throw e
          }
          // a split push failed midway: the chunks already accepted stay, only the unsent rows roll back
          partial = e
          res = e.response
        }
        pending.delete(stamped)
        // The server echoes rows it accepted (verified on the test account); a row it dropped silently
        // (stale `changed`, reused deleted id) is missing from the echo, so put back what we had before.
        const dropped: [string, string][] = []
        for (const [name, rows] of Object.entries(stamped)) {
          if (name === 'deletion') continue
          const echoed = new Set(((res as Record<string, unknown>)[name] as Row[] | undefined ?? []).map(r => entityKey(name, r)))
          for (const r of rows as Row[]) if (!echoed.has(entityKey(name, r))) dropped.push([name, entityKey(name, r)])
        }
        const unsent = new Set((partial?.unsent.deletion ?? []).map(d => `${d.object}\0${d.id}`))
        for (const [name, key] of rowKeys) if (unsent.has(`${name}\0${key}`) || (name === 'budget' && unsent.has(`tag\0${before.get(`budget\0${key}`)?.tag}`))) dropped.push([name, key])
        if (dropped.length > 0) restore(dropped)
        await received(res, true)
        if (partial) {
          setStatus({ error: partial.message })
          throw partial
        }
        if (dropped.length > 0) {
          const error = `ZenMoney did not accept ${dropped.length} change(s): ${dropped.map(([n, k]) => `${n} ${k}`).join(', ')}`
          setStatus({ error })
          throw new Error(error)
        }
      })
    },
    load(s) {
      collections = {}
      for (const name of Object.keys(lists)) delete lists[name]
      apply(s.data)
      cursor = s.serverTimestamp
      emit()
    },
    snapshot,
  }
  return store
}
