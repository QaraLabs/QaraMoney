import type { DiffEntities, EntityName } from '@qaramoney/zenmoney-api'
import { createContext, useContext, useSyncExternalStore } from 'react'
import type { Store, SyncStatus } from './store.ts'

export const StoreContext = createContext<Store | null>(null)

export function useStore(): Store {
  const store = useContext(StoreContext)
  if (!store) throw new Error('useStore outside StoreContext')
  return store
}

/** Entities by id (budget: `tag#date`). Re-renders only when this collection changes. */
export function useCollection<K extends EntityName>(name: K): ReadonlyMap<string, DiffEntities[K]> {
  const store = useStore()
  return useSyncExternalStore(store.subscribe, () => store.get(name))
}

export function useList<K extends EntityName>(name: K): readonly DiffEntities[K][] {
  const store = useStore()
  return useSyncExternalStore(store.subscribe, () => store.list(name))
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
