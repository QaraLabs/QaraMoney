// Sync state, cache reload and the encrypted vault (lock, passphrase, forget).
import { type FormEvent } from 'react'
import { useStore, useSyncStatus } from '../../data/hooks.ts'
import { changePassphrase, forgetAll, WrongPassphraseError } from '../../data/vault.ts'
import { locale, t, useT } from '../../i18n/index.ts'
import { BASE } from '../../router.tsx'
import { fixtureMode } from '../../shell/App.tsx'
import { ErrorText, useAction } from './ui.tsx'

const when = (ms: number) => new Date(ms).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'medium' })

export function DataSettings() {
  const store = useStore()
  const status = useSyncStatus()
  const { serverTimestamp, data } = store.snapshot()
  const reload = useAction()
  useT()

  // Drop the local copy and pull everything again; nothing is written to ZenMoney.
  const reloadData = () => {
    if (!confirm(t('data.reloadConfirm'))) return
    void reload.run(async () => {
      store.load({ serverTimestamp: 0, data: {} })
      await store.sync()
    })
  }

  async function forget() {
    if (!confirm(t('data.forgetConfirm'))) return
    await forgetAll()
    sessionStorage.clear()
    location.replace(`${BASE}/`)
  }

  return (
    <>
      <div className="settings-card">
        <h2>{t('data.sync')}</h2>
        <dl className="settings-facts">
          <dt>{t('data.lastSync')}</dt>
          <dd>{status.syncing ? t('sync.syncing') : status.lastSync ? when(status.lastSync) : t('data.notYet')}</dd>
          <dt>{t('data.serverTime')}</dt>
          <dd>
            {serverTimestamp ? `${when(serverTimestamp * 1000)} (${serverTimestamp})` : '—'}
          </dd>
          <dt>{t('data.objects')}</dt>
          <dd>
            {Object.entries(data)
              .filter(([, rows]) => rows.length)
              .map(([name, rows]) => `${name} ${rows.length}`)
              .join(' · ') || '—'}
          </dd>
        </dl>
        {status.error && <p className="bad small">{status.error}</p>}
        <ErrorText error={reload.error} />
        <div className="settings-actions">
          <button className="button" onClick={reloadData} disabled={reload.busy || status.syncing}>
            {reload.busy ? t('data.reloading') : t('data.reload')}
          </button>
          <span className="muted small">{t('data.reloadHint')}</span>
        </div>
      </div>

      {fixtureMode ? (
        <div className="settings-card">
          <h2>{t('data.security')}</h2>
          <p className="muted">{t('data.fixture')}</p>
        </div>
      ) : (
        <>
          <div className="settings-card">
            <h2>{t('data.security')}</h2>
            <p className="muted small">{t('data.securityHint')}</p>
            <div className="settings-actions">
              <button className="button" onClick={() => location.reload()}>
                {t('data.lockNow')}
              </button>
            </div>
          </div>
          <ChangePassphrase />
          <div className="settings-card">
            <h2>{t('data.forget')}</h2>
            <p className="muted small">{t('data.forgetHint')}</p>
            <div className="settings-actions">
              <button className="button danger" onClick={forget}>
                {t('data.forget')}
              </button>
            </div>
          </div>
        </>
      )}

      <div className="settings-card">
        <h2>{t('data.shared')}</h2>
        <p className="muted small">{t('data.sharedHint')}</p>
      </div>
    </>
  )
}

function ChangePassphrase() {
  const { busy, error, setError, run } = useAction()
  useT()
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const next = String(f.get('next'))
    if (next.length < 8) return setError(t('data.newShort'))
    if (next !== f.get('confirm')) return setError(t('data.newMismatch'))
    void run(async () => {
      try {
        await changePassphrase(String(f.get('current')), next)
      } catch (err) {
        throw err instanceof WrongPassphraseError ? new Error(t('data.wrongCurrent')) : err
      }
      alert(t('data.changed'))
      location.reload()
    })
  }
  return (
    <form className="settings-card" onSubmit={submit}>
      <h2>{t('data.change')}</h2>
      <label>
        {t('data.current')}
        <input name="current" type="password" autoComplete="current-password" required />
      </label>
      <div className="row2">
        <label>
          {t('data.next')}
          <input name="next" type="password" autoComplete="new-password" minLength={8} required />
        </label>
        <label>
          {t('data.repeat')}
          <input name="confirm" type="password" autoComplete="new-password" required />
        </label>
      </div>
      <ErrorText error={error} />
      <div className="settings-actions">
        <button className="button primary" disabled={busy}>
          {busy ? t('data.reencrypting') : t('data.change')}
        </button>
      </div>
    </form>
  )
}
