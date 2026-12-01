import { useEffect, useState } from 'react'
import { startAutoSync, useStore, useSyncStatus } from '../data/hooks.ts'
import { matchPath } from '../matchPath.ts'
import { BackupReminder } from '../pages/settings/backup.tsx'
import { Link, navigate, usePath } from '../router.tsx'
import { DEFAULT_PATH, routes } from '../routes.tsx'
import { setTheme, useTheme, type Theme } from '../theme.ts'

export function Shell({ fixture }: { fixture: boolean }) {
  const store = useStore()
  const path = usePath()
  const [navOpen, setNavOpen] = useState(false)
  useEffect(() => startAutoSync(store), [store])
  useEffect(() => {
    if (path === '/') navigate(DEFAULT_PATH, { replace: true })
    setNavOpen(false)
  }, [path])

  let page = <NotFound />
  for (const r of routes) {
    const params = matchPath(r.path, path)
    if (params) {
      page = <r.Page params={params} />
      break
    }
  }

  return (
    <div className="shell" data-nav-open={navOpen || undefined}>
      <header className="topbar">
        <button className="button icon" aria-label="Menu" aria-expanded={navOpen} onClick={() => setNavOpen(o => !o)}>
          ☰
        </button>
        <span className="brand">QaraMoney</span>
      </header>
      <aside className="sidebar">
        <div className="brand">QaraMoney</div>
        <nav>
          {routes
            .filter(r => r.nav)
            .map(r => (
              <Link key={r.path} to={r.path} className="nav-link">
                {r.title}
              </Link>
            ))}
        </nav>
        <div className="sidebar-foot">
          {fixture && <div className="badge">Fixture data</div>}
          <SyncIndicator />
          <ThemeToggle />
          {!fixture && (
            <button className="button" onClick={() => location.reload()} title="Drops the key from memory">
              Lock
            </button>
          )}
        </div>
      </aside>
      <main className="main" onClick={() => setNavOpen(false)}>
        <BackupReminder />
        {page}
      </main>
    </div>
  )
}

function SyncIndicator() {
  const store = useStore()
  const { syncing, lastSync, error } = useSyncStatus()
  const label = syncing ? 'Syncing…' : error ? 'Sync failed' : lastSync ? `Synced ${new Date(lastSync).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : 'Not synced'
  return (
    <div className="sync" role="status" title={error ?? undefined}>
      <span className={`dot ${syncing ? 'busy' : error ? 'bad' : 'ok'}`} aria-hidden />
      <span>{label}</span>
      <button className="button link" disabled={syncing} onClick={() => store.sync().catch(() => {})}>
        Sync now
      </button>
      {error && <div className="bad small">{error}</div>}
    </div>
  )
}

const THEMES: Theme[] = ['system', 'light', 'dark']

export function ThemeToggle() {
  const theme = useTheme()
  return (
    <div className="segmented" role="radiogroup" aria-label="Theme">
      {THEMES.map(t => (
        <button key={t} role="radio" aria-checked={theme === t} onClick={() => setTheme(t)}>
          {t[0]!.toUpperCase() + t.slice(1)}
        </button>
      ))}
    </div>
  )
}

function NotFound() {
  return (
    <section className="page">
      <h1>Not found</h1>
      <Link to={DEFAULT_PATH}>Go to accounts</Link>
    </section>
  )
}
