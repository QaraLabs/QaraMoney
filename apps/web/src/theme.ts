// Theme preference, local only. CSS follows prefers-color-scheme unless data-theme forces light or dark.
export type Theme = 'system' | 'light' | 'dark'
const KEY = 'qaramoney.theme'

export const getTheme = (): Theme => {
  const t = localStorage.getItem(KEY)
  return t === 'light' || t === 'dark' ? t : 'system'
}

export function setTheme(theme: Theme) {
  if (theme === 'system') localStorage.removeItem(KEY)
  else localStorage.setItem(KEY, theme)
  applyTheme()
}

export function applyTheme() {
  const t = getTheme()
  if (t === 'system') delete document.documentElement.dataset.theme
  else document.documentElement.dataset.theme = t
}
