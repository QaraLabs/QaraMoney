import { Fragment, useEffect, useState } from 'react'
import { startAutoSync, useStore, useSyncStatus } from '../data/hooks.ts'
import { LANGS, locale, setLang, useLang, useT } from '../i18n/index.ts'
import { matchPath } from '../matchPath.ts'
import { OperationPanel } from '../pages/OperationPanel.tsx'
import { BackupReminder } from '../pages/settings/backup.tsx'
import { Link, navigate, usePath } from '../router.tsx'
import { DEFAULT_PATH, routes } from '../routes.tsx'
import { setTheme, useTheme, type Theme } from '../theme.ts'

export function Shell({ fixture }: { fixture: boolean }) {
  const store = useStore()
  const path = usePath()
  const t = useT()
  const lang = useLang()
  const [creating, setCreating] = useState(false)
  useEffect(() => startAutoSync(store), [store])
  useEffect(() => {
    if (path === '/') navigate(DEFAULT_PATH, { replace: true })
  }, [path])

  let page = <NotFound />
  for (const r of routes) {
    const params = matchPath(r.path, path)
    if (params) {
      page = <r.Page params={params} />
      break
    }
  }

  const nav = routes.filter(r => r.nav)
  const foot = (
    <div className="sidebar-foot">
      {fixture && <div className="badge">{t('shell.fixture')}</div>}
      <SyncIndicator />
      <ThemeToggle />
      <LangToggle />
      {!fixture && (
        <button className="button" onClick={() => location.reload()} title={t('shell.lockHint')}>
          {t('shell.lock')}
        </button>
      )}
    </div>
  )

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">QaraMoney</div>
        <nav>
          {nav.map(r => (
            <Link key={r.path} to={r.path} className="nav-link">
              {t(r.title)}
            </Link>
          ))}
        </nav>
        {foot}
      </aside>
      <main className="main">
        <BackupReminder />
        {/* a language switch remounts the page, so memoised labels and dates follow it */}
        <Fragment key={lang}>{page}</Fragment>
        {/* phones have no sidebar: its sync, theme and lock live on the Settings menu */}
        {path === '/settings' && <div className="mobile-foot">{foot}</div>}
      </main>
      <nav className="tabbar" aria-label={t('shell.sections')}>
        {nav.map(r => (
          <Link key={r.path} to={r.path}>
            {t(r.path === '/settings' ? 'nav.more' : r.title)}
          </Link>
        ))}
      </nav>
      <button className="fab" aria-label={t('shell.newOperation')} onClick={() => setCreating(true)}>
        +
      </button>
      {creating && <OperationPanel target={{ mode: 'create' }} onClose={() => setCreating(false)} />}
    </div>
  )
}

function SyncIndicator() {
  const store = useStore()
  const { syncing, lastSync, error } = useSyncStatus()
  const t = useT()
  const label = syncing ? t('sync.syncing') : error ? t('sync.failed') : lastSync ? t('sync.synced', { time: new Date(lastSync).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }) }) : t('sync.never')
  return (
    <div className="sync" role="status" title={error ?? undefined}>
      <span className={`dot ${syncing ? 'busy' : error ? 'bad' : 'ok'}`} aria-hidden />
      <span>{label}</span>
      <button className="button link" disabled={syncing} onClick={() => store.sync().catch(() => {})}>
        {t('sync.now')}
      </button>
      {error && <div className="bad small">{error}</div>}
    </div>
  )
}

const THEMES: Theme[] = ['system', 'light', 'dark']

export function ThemeToggle() {
  const theme = useTheme()
  const t = useT()
  return (
    <div className="segmented" role="radiogroup" aria-label={t('theme')}>
      {THEMES.map(th => (
        <button key={th} role="radio" aria-checked={theme === th} onClick={() => setTheme(th)}>
          {t(`theme.${th}`)}
        </button>
      ))}
    </div>
  )
}

export function LangToggle() {
  const lang = useLang()
  const t = useT()
  return (
    <div className="segmented" role="radiogroup" aria-label={t('language')}>
      {LANGS.map(l => (
        <button key={l.id} role="radio" aria-checked={lang === l.id} lang={l.id} onClick={() => setLang(l.id)}>
          {l.label}
        </button>
      ))}
    </div>
  )
}

function NotFound() {
  const t = useT()
  return (
    <section className="page">
      <h1>{t('notFound')}</h1>
      <Link to={DEFAULT_PATH}>{t('notFound.back')}</Link>
    </section>
  )
}
