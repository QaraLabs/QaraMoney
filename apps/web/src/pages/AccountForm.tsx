// Create / edit an account: a whole ZenMoney `account` object built by @qaramoney/domain, saved through the store.
// A changed balance of an existing account is saved as a correcting operation, not as a new start balance.
import {
  ACCOUNT_TYPES,
  accountBalance,
  accountFormFrom,
  balanceCorrection,
  buildAccount,
  hasTerms,
  localDate,
  NO_TERMS_FORM,
  parseAmount,
  toDecimalString,
  type AccountForm as Form,
} from '@qaramoney/domain'
import type { Account, DiffPayload } from '@qaramoney/zenmoney-api'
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
  const transactions = useList('transaction')
  const user = useList('user')[0]
  const dialog = useRef<HTMLDialogElement>(null)
  const current = useMemo(() => (account ? accountBalance(account, transactions) : 0), [account, transactions])
  const used = useMemo(() => account !== null && transactions.some(t => !t.deleted && (t.incomeAccount === account.id || t.outcomeAccount === account.id)), [account, transactions])
  const [form, setForm] = useState<Form>(() =>
    account
      ? accountFormFrom(account)
      : { title: '', type: 'ccard', instrument: user?.currency ?? 0, startBalance: '', creditLimit: '', inBalance: true, savings: false, archive: false, ...NO_TERMS_FORM, startDate: localDate() },
  )
  // the balance the user saw when the form opened: a sync while it is open must not turn into a correction
  const [seen] = useState(() => ({ units: current, text: toDecimalString(current) }))
  const [balance, setBalance] = useState(seen.text)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm(f => ({ ...f, [key]: value }))
  const debt = account?.type === 'debt'
  const terms = hasTerms(form.type)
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
      const now = Math.floor(Date.now() / 1000)
      const row = buildAccount(form, { user: user.id, now, ...(account ? { base: account } : {}) })
      const changes: DiffPayload = { account: [row] }
      if (account && !debt && balance.trim() !== seen.text) {
        const target = parseAmount(balance)
        if (target === null) throw new Error('Balance: not a number')
        const correction = balanceCorrection(row, seen.units, balance.trim().startsWith('-') ? -target : target, { user: user.id, now, date: localDate() })
        if (correction) changes.transaction = [correction]
      }
      setBusy(true)
      await store.save(changes)
      dialog.current?.close()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setBusy(false)
    }
  }

  const title = account ? 'Edit account' : 'New account'
  const money = (label: string, value: string, onChange: (v: string) => void, hint?: string) => (
    <label title={hint}>
      {label}
      <span className="with-suffix">
        <input inputMode="decimal" autoComplete="off" placeholder="0" value={value} onChange={e => onChange(e.target.value)} />
        <span className="muted">{code}</span>
      </span>
    </label>
  )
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
            <select value={form.type} onChange={e => set('type', e.target.value)} disabled={debt}>
              {(debt ? [form.type] : ACCOUNT_TYPES).map(t => (
                <option key={t} value={t}>
                  {TYPE_LABEL[t] ?? t}
                </option>
              ))}
            </select>
          </label>
          <label>
            Currency
            <select value={form.instrument} onChange={e => set('instrument', Number(e.target.value))} disabled={debt || used} title={used ? 'Its operations are stored in this currency' : undefined}>
              {currencies.map(i => (
                <option key={i.id} value={i.id}>
                  {i.shortTitle} · {i.title}
                </option>
              ))}
            </select>
          </label>
        </div>
        {!debt && (
          <div className="row2">
            {account
              ? money('Balance', balance, setBalance, 'A different balance is saved as a correcting operation')
              : !terms && money('Start balance', form.startBalance, v => set('startBalance', v))}
            {terms ? money(form.type === 'loan' ? 'Loan amount' : 'Deposit amount', form.startBalance, v => set('startBalance', v)) : money('Credit limit', form.creditLimit, v => set('creditLimit', v))}
          </div>
        )}
        {terms && (
          <>
            <div className="row2">
              <label>
                Interest, % a year
                <input inputMode="decimal" autoComplete="off" value={form.percent} onChange={e => set('percent', e.target.value)} required />
              </label>
              <label>
                Start date
                <input type="date" value={form.startDate} onChange={e => set('startDate', e.target.value)} required />
              </label>
            </div>
            <div className="row2 acc-terms">
              <label>
                Term
                <span className="with-suffix">
                  <input type="number" min={1} value={form.endDateOffset} onChange={e => set('endDateOffset', e.target.value)} required />
                  <select value={form.endDateOffsetInterval} onChange={e => set('endDateOffsetInterval', e.target.value as Form['endDateOffsetInterval'])} aria-label="Term unit">
                    <option value="day">days</option>
                    <option value="month">months</option>
                    <option value="year">years</option>
                  </select>
                </span>
              </label>
              <label>
                {form.type === 'loan' ? 'Payment every' : 'Interest paid every'}
                <span className="with-suffix">
                  {form.payoffInterval && <input type="number" min={1} value={form.payoffStep} onChange={e => set('payoffStep', e.target.value)} aria-label="Every" />}
                  <select value={form.payoffInterval} onChange={e => set('payoffInterval', e.target.value as Form['payoffInterval'])} aria-label="Payment interval">
                    <option value="month">months</option>
                    <option value="year">years</option>
                    <option value="">at the end</option>
                  </select>
                </span>
              </label>
            </div>
            <label className="inline">
              <input type="checkbox" checked={form.capitalization} onChange={e => set('capitalization', e.target.checked)} /> {form.type === 'loan' ? 'Annuity (equal payments)' : 'Capitalise interest'}
            </label>
          </>
        )}
        {account && !debt && <p className="muted small">A changed balance is recorded as a “Balance correction” income or expense today.</p>}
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
