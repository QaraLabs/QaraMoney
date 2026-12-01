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
import { errorText, isKey, t, useT } from '../i18n/index.ts'

export const typeLabel = (type: string, key = `account.type.${type}`) => (isKey(key) ? t(key) : type)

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
  useT()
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
      if (!user) throw new Error(t('err.noUser'))
      const now = Math.floor(Date.now() / 1000)
      const row = buildAccount(form, { user: user.id, now, ...(account ? { base: account } : {}) })
      const changes: DiffPayload = { account: [row] }
      if (account && !debt && balance.trim() !== seen.text) {
        const target = parseAmount(balance)
        if (target === null) throw new Error(t('err.balanceNaN'))
        const correction = balanceCorrection(row, seen.units, balance.trim().startsWith('-') ? -target : target, { user: user.id, now, date: localDate() })
        if (correction) changes.transaction = [correction]
      }
      setBusy(true)
      await store.save(changes)
      dialog.current?.close()
    } catch (err) {
      setError(errorText(err))
      setBusy(false)
    }
  }

  const title = t(account ? 'acc.edit' : 'acc.new')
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
          <button type="button" className="button icon" aria-label={t('close')} onClick={() => dialog.current?.close()}>
            ×
          </button>
        </header>
        <label>
          {t('acc.title')}
          <input value={form.title} onChange={e => set('title', e.target.value)} required maxLength={100} />
        </label>
        <div className="row2">
          <label>
            {t('acc.type')}
            <select value={form.type} onChange={e => set('type', e.target.value)} disabled={debt}>
              {(debt ? [form.type] : ACCOUNT_TYPES).map(x => (
                <option key={x} value={x}>
                  {typeLabel(x)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t('currency')}
            <select value={form.instrument} onChange={e => set('instrument', Number(e.target.value))} disabled={debt || used} title={used ? t('acc.currencyLocked') : undefined}>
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
              ? money(t('balance'), balance, setBalance, t('acc.balanceHint'))
              : !terms && money(t('acc.startBalance'), form.startBalance, v => set('startBalance', v))}
            {terms ? money(t(form.type === 'loan' ? 'acc.loanAmount' : 'acc.depositAmount'), form.startBalance, v => set('startBalance', v)) : money(t('acc.creditLimit'), form.creditLimit, v => set('creditLimit', v))}
          </div>
        )}
        {terms && (
          <>
            <div className="row2">
              <label>
                {t('acc.interest')}
                <input inputMode="decimal" autoComplete="off" value={form.percent} onChange={e => set('percent', e.target.value)} required />
              </label>
              <label>
                {t('acc.startDate')}
                <input type="date" value={form.startDate} onChange={e => set('startDate', e.target.value)} required />
              </label>
            </div>
            <div className="row2 acc-terms">
              <label>
                {t('acc.term')}
                <span className="with-suffix">
                  <input type="number" min={1} value={form.endDateOffset} onChange={e => set('endDateOffset', e.target.value)} required />
                  <select value={form.endDateOffsetInterval} onChange={e => set('endDateOffsetInterval', e.target.value as Form['endDateOffsetInterval'])} aria-label={t('acc.termUnit')}>
                    <option value="day">{t('unit.days')}</option>
                    <option value="month">{t('unit.months')}</option>
                    <option value="year">{t('unit.years')}</option>
                  </select>
                </span>
              </label>
              <label>
                {t(form.type === 'loan' ? 'acc.paymentEvery' : 'acc.interestEvery')}
                <span className="with-suffix">
                  {form.payoffInterval && <input type="number" min={1} value={form.payoffStep} onChange={e => set('payoffStep', e.target.value)} aria-label={t('acc.every')} />}
                  <select value={form.payoffInterval} onChange={e => set('payoffInterval', e.target.value as Form['payoffInterval'])} aria-label={t('acc.paymentInterval')}>
                    <option value="month">{t('unit.months')}</option>
                    <option value="year">{t('unit.years')}</option>
                    <option value="">{t('acc.atEnd')}</option>
                  </select>
                </span>
              </label>
            </div>
            <label className="inline">
              <input type="checkbox" checked={form.capitalization} onChange={e => set('capitalization', e.target.checked)} /> {t(form.type === 'loan' ? 'acc.annuity' : 'acc.capitalise')}
            </label>
          </>
        )}
        {account && !debt && <p className="muted small">{t('acc.correctionNote')}</p>}
        <label className="inline">
          <input type="checkbox" checked={form.inBalance} onChange={e => set('inBalance', e.target.checked)} /> {t('acc.countInTotal')}
        </label>
        <label className="inline">
          <input type="checkbox" checked={form.savings} onChange={e => set('savings', e.target.checked)} /> {t('acc.savingsAccount')}
        </label>
        {account && (
          <label className="inline">
            <input type="checkbox" checked={form.archive} onChange={e => set('archive', e.target.checked)} /> {t('acc.archivedHidden')}
          </label>
        )}
        {error && (
          <p className="bad" role="alert">
            {error}
          </p>
        )}
        <footer className="sheet-foot">
          <button className="button primary" disabled={busy}>
            {busy ? t('saving') : t(account ? 'save' : 'create')}
          </button>
        </footer>
      </form>
    </dialog>
  )
}
