import { ZenMoneyError } from '@qaramoney/zenmoney-api'
import { useEffect, useState, type FormEvent } from 'react'
import { StoreContext } from '../data/hooks.ts'
import { fixtureSource, zenmoneySource } from '../data/source.ts'
import { createStore, type Snapshot, type Store } from '../data/store.ts'
import { createVault, forgetAll, hasVault, loadCache, saveCache, unlockVault, WrongPassphraseError } from '../data/vault.ts'
import { Shell } from './Shell.tsx'

// `?fixture` switches to synthetic data for this tab (no network, nothing stored); `?fixture=0` switches back.
const FIXTURE_KEY = 'qaramoney.fixture'
const param = new URLSearchParams(location.search).get('fixture')
if (param !== null) sessionStorage.setItem(FIXTURE_KEY, param === '0' ? '' : '1')
export const fixtureMode = sessionStorage.getItem(FIXTURE_KEY) === '1'

type Phase = { name: 'loading' } | { name: 'setup' } | { name: 'locked' } | { name: 'ready'; store: Store }

const tokenStore = (token: string, key: CryptoKey) => createStore(zenmoneySource(token), { persist: s => saveCache(key, s) })

function describe(e: unknown): string {
  if (e instanceof ZenMoneyError && e.status === 401) return 'ZenMoney rejected the token (401).'
  return e instanceof Error ? e.message : String(e)
}

export function App() {
  const [phase, setPhase] = useState<Phase>({ name: 'loading' })

  useEffect(() => {
    if (fixtureMode) {
      void import('@qaramoney/zenmoney-api/fixtures/diff-full').then(m => setPhase({ name: 'ready', store: createStore(fixtureSource(m.diffFull)) }))
    } else {
      hasVault().then(
        has => setPhase(has ? { name: 'locked' } : { name: 'setup' }),
        () => setPhase({ name: 'setup' }),
      )
    }
  }, [])

  if (phase.name === 'loading') return <div className="center muted">Loading…</div>
  if (phase.name === 'setup') return <Setup onReady={store => setPhase({ name: 'ready', store })} />
  if (phase.name === 'locked') return <Unlock onReady={store => setPhase({ name: 'ready', store })} />
  return (
    <StoreContext value={phase.store}>
      <Shell fixture={fixtureMode} />
    </StoreContext>
  )
}

function useSubmit(action: (form: FormData) => Promise<void>) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    action(new FormData(e.currentTarget)).catch(err => {
      setError(describe(err))
      setBusy(false)
    })
  }
  return { busy, error, onSubmit }
}

function Setup({ onReady }: { onReady: (store: Store) => void }) {
  const { busy, error, onSubmit } = useSubmit(async form => {
    const token = String(form.get('token')).trim()
    const pass = String(form.get('passphrase'))
    if (!token) throw new Error('Enter the ZenMoney token.')
    if (pass.length < 8) throw new Error('The passphrase needs at least 8 characters.')
    if (pass !== form.get('confirm')) throw new Error('Passphrases do not match.')
    const key = await createVault(token, pass)
    const store = tokenStore(token, key)
    try {
      await store.sync() // proves the token works before we keep it
    } catch (e) {
      await forgetAll()
      throw e
    }
    onReady(store)
  })
  return (
    <form className="gate" onSubmit={onSubmit}>
      <h1>Connect ZenMoney</h1>
      <p className="muted">
        Paste a ZenMoney API token. It is encrypted with your passphrase and kept only in this
        browser.
      </p>
      <label>
        Token
        <input name="token" type="password" autoComplete="off" spellCheck={false} required />
      </label>
      <label>
        Passphrase
        <input name="passphrase" type="password" autoComplete="new-password" minLength={8} required />
      </label>
      <label>
        Repeat passphrase
        <input name="confirm" type="password" autoComplete="new-password" required />
      </label>
      {error && <p className="bad" role="alert">{error}</p>}
      <button className="button primary" disabled={busy}>
        {busy ? 'Connecting…' : 'Connect'}
      </button>
    </form>
  )
}

function Unlock({ onReady }: { onReady: (store: Store) => void }) {
  const { busy, error, onSubmit } = useSubmit(async form => {
    let unlocked
    try {
      unlocked = await unlockVault(String(form.get('passphrase')))
    } catch (e) {
      throw e instanceof WrongPassphraseError ? e : new Error(`Could not open the vault: ${describe(e)}`)
    }
    const store = tokenStore(unlocked.token, unlocked.key)
    // a cache sealed under an older key (passphrase changed while a sync was writing) is dropped: full sync instead
    const cached = await loadCache<Snapshot>(unlocked.key).catch(() => undefined)
    if (cached) store.load(cached)
    onReady(store)
  })
  async function forget() {
    if (!confirm('Delete the saved token and cached data from this browser?')) return
    await forgetAll()
    location.reload()
  }
  return (
    <form className="gate" onSubmit={onSubmit}>
      <h1>Unlock QaraMoney</h1>
      <label>
        Passphrase
        <input name="passphrase" type="password" autoComplete="current-password" autoFocus required />
      </label>
      {error && <p className="bad" role="alert">{error}</p>}
      <button className="button primary" disabled={busy}>
        {busy ? 'Unlocking…' : 'Unlock'}
      </button>
      <button type="button" className="button link" onClick={forget}>
        Forgot the passphrase? Forget everything
      </button>
    </form>
  )
}
