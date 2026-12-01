// Create / edit an account: a whole ZenMoney `account` object built by @qaramoney/domain, saved through the store.
import { accountFormFrom, buildAccount, EDITABLE_TYPES, type AccountForm as Form } from '@qaramoney/domain'
import type { Account } from '@qaramoney/zenmoney-api'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useCollection, useList, useStore } from '../data/hooks.ts'

export const TYPE_LABEL: Record<string, string> = {
  cash: 'Cash',
  ccard: 'Card',
  checking: 'Bank account',
  emoney: 'E-wallet',
  deposit: 'Deposit',
  loan: 'Loan',
  debt: 'Debts',
}

export function AccountForm({ account, onClose }: { account: Account | null; onClose: () => void }) {
  const store = useStore()
  const instruments = useCollection('instrument')
  const user = useList('user')[0]
  const dialog = useRef<HTMLDialogElement>(null)
  const [form, setForm] = useState<Form>(() =>
    account
      ? accountFormFrom(account)
      : { title: '', type: 'ccard', instrument: user?.currency ?? 0, startBalance: '', creditLimit: '', inBalance: true, savings: false, archive: false },
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm(f => ({ ...f, [key]: value }))
  // loans, deposits and the debt account keep their type, currency and start balance
  const fixed = account !== null && !EDITABLE_TYPES.includes(account.type)
  const currencies = useMemo(() => [...instruments.values()].sort((a, b) => a.shortTitle.localeCompare(b.shortTitle)), [instruments])
  const code = instruments.get(String(form.instrument))?.shortTitle

  useEffect(() => {
    dialog.current?.showModal()
    dialog.current?.querySelector<HTMLInputElement>('input')?.focus()
  }, [])

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setError(null)
    try {
      if (!user) throw new Error('No ZenMoney user loaded yet; sync first.')
      const row = buildAccount(form, { user: user.id, now: Math.floor(Date.now() / 1000), ...(account ? { base: account } : {}) })
      setBusy(true)
      await store.save({ account: [row] })
      dialog.current?.close()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setBusy(false)
    }
  }

  const title = account ? 'Edit account' : 'New account'
  return (
    <dialog ref={dialog} className="sheet" onClose={onClose} aria-label={title}>
      <form onSubmit={submit}>
        <header className="sheet-head">
          <h2>{title}</h2>
          <button type="button" className="button icon" aria-label="Close" onClick={() => dialog.current?.close()}>
            ×
          </button>
        </header>
        <label>
          Title
          <input value={form.title} onChange={e => set('title', e.target.value)} required maxLength={100} />
        </label>
        <div className="row2">
          <label>
            Type
            <select value={form.type} onChange={e => set('type', e.target.value)} disabled={fixed}>
              {(fixed ? [form.type] : EDITABLE_TYPES).map(t => (
                <option key={t} value={t}>
                  {TYPE_LABEL[t] ?? t}
                </option>
              ))}
            </select>
          </label>
          <label>
            Currency
            <select value={form.instrument} onChange={e => set('instrument', Number(e.target.value))} disabled={account !== null} title={account ? 'Operations are stored in this currency' : undefined}>
              {currencies.map(i => (
                <option key={i.id} value={i.id}>
                  {i.shortTitle} · {i.title}
                </option>
              ))}
            </select>
          </label>
        </div>
        {!fixed && (
          <div className="row2">
            <label>
              Start balance
              <span className="with-suffix">
                <input inputMode="decimal" autoComplete="off" placeholder="0" value={form.startBalance} onChange={e => set('startBalance', e.target.value)} />
                <span className="muted">{code}</span>
              </span>
            </label>
            <label>
              Credit limit
              <span className="with-suffix">
                <input inputMode="decimal" autoComplete="off" placeholder="0" value={form.creditLimit} onChange={e => set('creditLimit', e.target.value)} />
                <span className="muted">{code}</span>
              </span>
            </label>
          </div>
        )}
        {fixed && <p className="muted small">Type, currency and terms of loans, deposits and the debt account are edited in ZenMoney.</p>}
        <label className="inline">
          <input type="checkbox" checked={form.inBalance} onChange={e => set('inBalance', e.target.checked)} /> Count in the total balance
        </label>
        <label className="inline">
          <input type="checkbox" checked={form.savings} onChange={e => set('savings', e.target.checked)} /> Savings account
        </label>
        {account && (
          <label className="inline">
            <input type="checkbox" checked={form.archive} onChange={e => set('archive', e.target.checked)} /> Archived (hidden from lists and forms)
          </label>
        )}
        {error && (
          <p className="bad" role="alert">
            {error}
          </p>
        )}
        <footer className="sheet-foot">
          <button className="button primary" disabled={busy}>
            {busy ? 'Saving…' : account ? 'Save' : 'Create'}
          </button>
        </footer>
      </form>
    </dialog>
  )
}
