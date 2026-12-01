// Sync state, cache reload and the encrypted vault (lock, passphrase, forget).
import { type FormEvent } from 'react'
import { useStore, useSyncStatus } from '../../data/hooks.ts'
import { changePassphrase, forgetAll, WrongPassphraseError } from '../../data/vault.ts'
import { BASE } from '../../router.tsx'
import { fixtureMode } from '../../shell/App.tsx'
import { ErrorText, useAction } from './ui.tsx'

const when = (ms: number) => new Date(ms).toLocaleString([], { dateStyle: 'medium', timeStyle: 'medium' })

export function DataSettings() {
  const store = useStore()
  const status = useSyncStatus()
  const { serverTimestamp, data } = store.snapshot()
  const reload = useAction()

  // Drop the local copy and pull everything again; nothing is written to ZenMoney.
  const reloadData = () => {
    if (!confirm('Drop the local copy and download everything from ZenMoney again?')) return
    void reload.run(async () => {
      store.load({ serverTimestamp: 0, data: {} })
      await store.sync()
    })
  }

  async function forget() {
    if (!confirm('Delete the saved token and all cached data from this browser? ZenMoney itself is not touched.')) return
    await forgetAll()
    sessionStorage.clear()
    location.replace(`${BASE}/`)
  }

  return (
    <>
      <div className="settings-card">
        <h2>Sync</h2>
        <dl className="settings-facts">
          <dt>Last sync</dt>
          <dd>{status.syncing ? 'Syncing…' : status.lastSync ? when(status.lastSync) : 'Not yet'}</dd>
          <dt>Server timestamp</dt>
          <dd>
            {serverTimestamp ? `${when(serverTimestamp * 1000)} (${serverTimestamp})` : '—'}
          </dd>
          <dt>Objects</dt>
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
            {reload.busy ? 'Reloading…' : 'Reload data'}
          </button>
          <span className="muted small">Wipes the local copy and runs a full sync.</span>
        </div>
      </div>

      {fixtureMode ? (
        <div className="settings-card">
          <h2>Security</h2>
          <p className="muted">Fixture data: nothing is stored in this browser, so there is nothing to lock or encrypt.</p>
        </div>
      ) : (
        <>
          <div className="settings-card">
            <h2>Security</h2>
            <p className="muted small">
              The token and the cached data are encrypted at rest with your passphrase; the key lives only in this tab's memory. Locking drops it.
            </p>
            <div className="settings-actions">
              <button className="button" onClick={() => location.reload()}>
                Lock now
              </button>
            </div>
          </div>
          <ChangePassphrase />
          <div className="settings-card">
            <h2>Forget everything</h2>
            <p className="muted small">Deletes the token and the cached data from this browser. ZenMoney itself is not touched; you will need the token again.</p>
            <div className="settings-actions">
              <button className="button danger" onClick={forget}>
                Forget everything
              </button>
            </div>
          </div>
        </>
      )}

      <div className="settings-card">
        <h2>Shared access</h2>
        <p className="muted small">
          Not available: inviting family members needs a server. Use the ZenMoney app to share the account.
        </p>
      </div>
    </>
  )
}

function ChangePassphrase() {
  const { busy, error, setError, run } = useAction()
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const next = String(f.get('next'))
    if (next.length < 8) return setError('The new passphrase needs at least 8 characters.')
    if (next !== f.get('confirm')) return setError('The new passphrases do not match.')
    void run(async () => {
      try {
        await changePassphrase(String(f.get('current')), next)
      } catch (err) {
        throw err instanceof WrongPassphraseError ? new Error('The current passphrase is wrong.') : err
      }
      alert('Passphrase changed. Unlock with the new one.')
      location.reload()
    })
  }
  return (
    <form className="settings-card" onSubmit={submit}>
      <h2>Change passphrase</h2>
      <label>
        Current passphrase
        <input name="current" type="password" autoComplete="current-password" required />
      </label>
      <div className="row2">
        <label>
          New passphrase
          <input name="next" type="password" autoComplete="new-password" minLength={8} required />
        </label>
        <label>
          Repeat new passphrase
          <input name="confirm" type="password" autoComplete="new-password" required />
        </label>
      </div>
      <ErrorText error={error} />
      <div className="settings-actions">
        <button className="button primary" disabled={busy}>
          {busy ? 'Re-encrypting…' : 'Change passphrase'}
        </button>
      </div>
    </form>
  )
}
