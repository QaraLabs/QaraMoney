// Theme preference, local only. CSS follows prefers-color-scheme unless data-theme forces light or dark.
// localStorage is the one source of truth; every toggle re-renders through useTheme.
import { useSyncExternalStore } from 'react'

export type Theme = 'system' | 'light' | 'dark'
const KEY = 'qaramoney.theme'
const listeners = new Set<() => void>()

export const getTheme = (): Theme => {
  const t = localStorage.getItem(KEY)
  return t === 'light' || t === 'dark' ? t : 'system'
}

export function setTheme(theme: Theme) {
  if (theme === 'system') localStorage.removeItem(KEY)
  else localStorage.setItem(KEY, theme)
  applyTheme()
  listeners.forEach(l => l())
}

export function applyTheme() {
  const t = getTheme()
  if (t === 'system') delete document.documentElement.dataset.theme
  else document.documentElement.dataset.theme = t
}

const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l))
export const useTheme = () => useSyncExternalStore(subscribe, getTheme)
