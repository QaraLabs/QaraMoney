import { serviceIds } from '@qaramoney/domain'
import type { DiffEntities, EntityName } from '@qaramoney/zenmoney-api'
import { createContext, useContext, useSyncExternalStore } from 'react'
import type { Store, SyncStatus } from './store.ts'

export const StoreContext = createContext<Store | null>(null)

export function useStore(): Store {
  const store = useContext(StoreContext)
  if (!store) throw new Error('useStore outside StoreContext')
  return store
}

// Other clients' service reminders, their markers and their data account are hidden from every screen.
const HIDDEN: Partial<Record<EntityName, (row: any, ids: ReturnType<typeof serviceIds>) => boolean>> = {
  account: (a, ids) => ids.accounts.has(a.id),
  reminder: (r, ids) => ids.reminders.has(r.id),
  reminderMarker: (m, ids) => ids.reminders.has(m.reminder),
}
const visible = new WeakMap<object, object>()

function hideService<T extends object>(store: Store, name: EntityName, value: T, toVisible: (keep: (row: any) => boolean) => T): T {
  const hidden = HIDDEN[name]
  if (!hidden) return value
  const ids = serviceIds(store.list('reminder'), store.list('account'))
  if (ids.reminders.size === 0) return value
  // cached per source object: the store hands out a new list/map only when the collection changes.
  // shortcut: a new service reminder for an unchanged account map shows up after the next account change; fine for rare writes.
  let out = visible.get(value) as T | undefined
  if (!out) visible.set(value, (out = toVisible(row => !hidden(row, ids))))
  return out
}

/** Entities by id (budget: `tag#date`). Re-renders only when this collection changes. */
export function useCollection<K extends EntityName>(name: K): ReadonlyMap<string, DiffEntities[K]> {
  const store = useStore()
  return useSyncExternalStore(store.subscribe, () => {
    const map = store.get(name)
    return hideService(store, name, map, keep => new Map([...map].filter(([, v]) => keep(v))))
  })
}

export function useList<K extends EntityName>(name: K): readonly DiffEntities[K][] {
  const store = useStore()
  return useSyncExternalStore(store.subscribe, () => {
    const list = store.list(name)
    return hideService(store, name, list, keep => list.filter(keep))
  })
}

export function useSyncStatus(): SyncStatus {
  const store = useStore()
  return useSyncExternalStore(store.subscribe, store.status)
}

/** Syncs now, on window focus / tab shown, and every `intervalMs` while the tab is visible. */
export function startAutoSync(store: Store, intervalMs = 60_000): () => void {
  const tick = () => {
    if (document.visibilityState === 'visible') store.sync().catch(() => {}) // the error is in store.status()
  }
  tick()
  const timer = window.setInterval(tick, intervalMs)
  window.addEventListener('focus', tick)
  document.addEventListener('visibilitychange', tick)
  return () => {
    window.clearInterval(timer)
    window.removeEventListener('focus', tick)
    document.removeEventListener('visibilitychange', tick)
  }
}
