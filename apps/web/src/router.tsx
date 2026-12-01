// Tiny history router: enough for flat routes with `:params`. Swap for a library if nesting/loaders are needed.
import { useSyncExternalStore, type AnchorHTMLAttributes, type MouseEvent } from 'react'

const subscribe = (cb: () => void) => {
  window.addEventListener('popstate', cb)
  return () => window.removeEventListener('popstate', cb)
}

// App paths are relative to the deploy base (`/` locally, `/QaraMoney/` on GitHub Pages).
export const BASE = import.meta.env.BASE_URL.replace(/\/$/, '')
const appPath = (pathname: string) => (pathname.startsWith(BASE) ? pathname.slice(BASE.length) : pathname) || '/'

export const usePath = () => useSyncExternalStore(subscribe, () => appPath(window.location.pathname))

export function navigate(to: string, { replace = false } = {}) {
  history[replace ? 'replaceState' : 'pushState'](null, '', BASE + to)
  window.dispatchEvent(new PopStateEvent('popstate'))
}

/** `/accounts/:id` vs `/accounts/42` -> `{ id: '42' }`; null when it does not match. */
export function matchPath(pattern: string, path: string): Record<string, string> | null {
  const p = pattern.split('/')
  const s = path.replace(/\/$/, '').split('/')
  if (p.length !== s.length) return null
  const params: Record<string, string> = {}
  for (let i = 0; i < p.length; i++) {
    const part = p[i]!
    if (part.startsWith(':')) params[part.slice(1)] = decodeURIComponent(s[i]!)
    else if (part !== s[i]) return null
  }
  return params
}

export function Link({ to, onClick, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { to: string }) {
  const path = usePath()
  const handle = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e)
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    navigate(to)
  }
  const current = path === to || path.startsWith(`${to}/`)
  return <a href={BASE + to} aria-current={current ? 'page' : undefined} onClick={handle} {...props} />
}
