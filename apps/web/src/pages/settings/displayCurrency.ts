// Display currency for reports, local only (like the theme). null = the ZenMoney main currency (`user.currency`).
// Amounts are converted at current `instrument.rate`: the API has no rate history.
import { useSyncExternalStore } from 'react'

const KEY = 'qaramoney.displayCurrency'
const listeners = new Set<() => void>()

export const getDisplayCurrency = (): number | null => Number(localStorage.getItem(KEY)) || null

export function setDisplayCurrency(id: number | null) {
  if (id) localStorage.setItem(KEY, String(id))
  else localStorage.removeItem(KEY)
  listeners.forEach(l => l())
}

const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l))

/** The chosen display currency if it is a known instrument, else `fallback` (the main currency). */
export function useDisplayCurrency<T extends number | null | undefined>(fallback: T, known: (id: number) => boolean): number | T {
  const id = useSyncExternalStore(subscribe, getDisplayCurrency)
  return id !== null && known(id) ? id : fallback
}
