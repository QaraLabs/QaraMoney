// Create / edit / confirm-planned panel. Builds whole ZenMoney objects with @qaramoney/domain and saves them
// through the store (optimistic, then reconciled with the server's echo).
import { addInterval, buildRepeat, buildTransaction, formFrom, localDate, transactionKind, type OperationForm, type Repeat, type RepeatInterval } from '@qaramoney/domain'
import type { DiffPayload, ReminderMarker, Transaction } from '@qaramoney/zenmoney-api'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useCollection, useList, useStore } from '../data/hooks.ts'

export type PanelTarget = { mode: 'create' } | { mode: 'edit'; transaction: Transaction } | { mode: 'confirm'; marker: ReminderMarker }

const KINDS = [
  ['expense', 'Expense'],
  ['income', 'Income'],
  ['transfer', 'Transfer'],
  ['debt', 'Debt'],
] as const

export function OperationPanel({ target, onClose }: { target: PanelTarget; onClose: () => void }) {
  const store = useStore()
  const accounts = useCollection('account')
  const tags = useCollection('tag')
  const merchants = useCollection('merchant')
  const instruments = useCollection('instrument')
  const transactions = useList('transaction')
  const user = useList('user')[0]
  const dialog = useRef<HTMLDialogElement>(null)
  const today = localDate()

  const [form, setForm] = useState<OperationForm>(() => {
    if (target.mode === 'edit') {
      const t = target.transaction
      return formFrom(t, accounts, t.merchant ? merchants.get(t.merchant)?.title : undefined)
    }
    if (target.mode === 'confirm') {
      const m = target.marker
      return { ...formFrom(m, accounts, m.merchant ? merchants.get(m.merchant)?.title : undefined), date: today }
    }
    const last = [...transactions].sort((a, b) => b.created - a.created).find(t => !t.deleted && accounts.get(t.outcomeAccount ?? '')?.type !== 'debt')
    const first = [...accounts.values()].find(a => !a.archive && a.type !== 'debt')
    return { kind: 'expense', amount: '', toAmount: '', account: last?.outcomeAccount ?? first?.id ?? '', toAccount: null, debt: 'lent', tag: null, payee: '', date: today, comment: '' }
  })
  const [repeat, setRepeat] = useState<(Repeat & { on: boolean }) | null>(target.mode === 'create' ? { on: false, interval: 'month', step: 1, endDate: null } : null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const set = <K extends keyof OperationForm>(key: K, value: OperationForm[K]) => setForm(f => ({ ...f, [key]: value }))

  useEffect(() => {
    dialog.current?.showModal()
    dialog.current?.querySelector<HTMLInputElement>('input[inputmode=decimal]')?.focus() // showModal would focus the close button
  }, [])

  const moneyAccounts = useMemo(
    () => [...accounts.values()].filter(a => a.type !== 'debt' && (!a.archive || a.id === form.account || a.id === form.toAccount)).sort((a, b) => a.title.localeCompare(b.title)),
    [accounts, form.account, form.toAccount],
  )
  const code = (accountId: string | null) => (accountId ? instruments.get(String(accounts.get(accountId)?.instrument))?.shortTitle : undefined)
  const fromCode = code(form.account)
  const toCode = code(form.toAccount)
  const categorised = form.kind === 'expense' || form.kind === 'income'

  const tagOptions = useMemo(() => {
    const fits = (t: { showIncome: boolean; showOutcome: boolean }) => (form.kind === 'income' ? t.showIncome : t.showOutcome) || (!t.showIncome && !t.showOutcome)
    return tagTree([...tags.values()].filter(t => t.id === form.tag || (!t.archive && fits(t))))
  }, [tags, form.kind, form.tag])
  // the categories last used for this kind, newest first
  const suggested = useMemo(() => {
    const seen = new Set<string>()
    for (const t of [...transactions].sort((a, b) => b.changed - a.changed)) {
      const tag = t.tag?.[0]
      if (seen.size >= 5) break
      if (!t.deleted && tag && tags.has(tag) && !tags.get(tag)!.archive && transactionKind(t, accounts) === form.kind) seen.add(tag)
    }
    return [...seen]
  }, [transactions, tags, accounts, form.kind])
  const merchantTitles = useMemo(() => [...new Set([...merchants.values()].map(m => m.title))].sort(), [merchants])

  async function submit(e?: FormEvent) {
    e?.preventDefault()
    if (busy) return
    setError(null)
    try {
      if (!user) throw new Error('No ZenMoney user loaded yet; sync first.')
      const base = target.mode === 'edit' ? target.transaction : undefined
      const transaction = buildTransaction(form, {
        user: user.id,
        now: Math.floor(Date.now() / 1000),
        accounts,
        merchants: merchants.values(),
        ...(base ? { base } : {}),
        ...(target.mode === 'confirm' ? { reminderMarker: target.marker.id } : {}),
      })
      let changes: DiffPayload = { transaction: [transaction] }
      if (target.mode === 'confirm') changes.reminderMarker = [{ ...target.marker, state: 'processed' }]
      if (repeat?.on) {
        const r = buildRepeat(transaction, repeat)
        changes = { transaction: [r.transaction], reminder: [r.reminder], reminderMarker: r.reminderMarker }
      }
      setBusy(true)
      await store.save(changes)
      dialog.current?.close()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setBusy(false)
    }
  }

  async function remove() {
    if (target.mode !== 'edit' || !confirm('Delete this operation? It is marked deleted in ZenMoney.')) return
    setBusy(true)
    try {
      // ZenMoney itself marks a linked reminderMarker `deleted` (the push echo brings it) and refuses to set it back to
      // `planned` or to take a fresh planned marker for that date (test account, 2026-12-01)
      await store.save({ transaction: [{ ...target.transaction, deleted: true }] })
      dialog.current?.close()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setBusy(false)
    }
  }

  const title = target.mode === 'create' ? 'New operation' : target.mode === 'edit' ? 'Edit operation' : 'Confirm planned operation'
  return (
    <dialog ref={dialog} className="sheet" onClose={onClose} aria-label={title}>
      <form
        onSubmit={submit}
        onKeyDown={e => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void submit(e)
        }}
      >
        <header className="sheet-head">
          <h2>{title}</h2>
          <button type="button" className="button icon" aria-label="Close" onClick={() => dialog.current?.close()}>
            ×
          </button>
        </header>
        {target.mode === 'confirm' && <p className="muted small">Planned for {target.marker.date}. Saving records it as done and marks the plan processed.</p>}

        <div className="segmented kinds" role="radiogroup" aria-label="Type">
          {KINDS.map(([k, label]) => (
            <button type="button" key={k} role="radio" aria-checked={form.kind === k} onClick={() => set('kind', k)}>
              {label}
            </button>
          ))}
        </div>

        <label>
          {form.kind === 'transfer' ? 'Amount sent' : 'Amount'}
          <span className="with-suffix">
            <input inputMode="decimal" autoComplete="off" placeholder="0" value={form.amount} onChange={e => set('amount', e.target.value)} required />
            <span className="muted">{fromCode}</span>
          </span>
        </label>

        {form.kind === 'debt' && (
          <div className="segmented" role="radiogroup" aria-label="Direction">
            <button type="button" role="radio" aria-checked={form.debt === 'lent'} onClick={() => set('debt', 'lent')}>
              I lent / returned a debt
            </button>
            <button type="button" role="radio" aria-checked={form.debt === 'borrowed'} onClick={() => set('debt', 'borrowed')}>
              I borrowed / was repaid
            </button>
          </div>
        )}

        <div className="row2">
          <label>
            {form.kind === 'transfer' ? 'From' : 'Account'}
            <select value={form.account} onChange={e => set('account', e.target.value)} required>
              <option value="" disabled>
                Choose…
              </option>
              {moneyAccounts.map(a => (
                <option key={a.id} value={a.id}>
                  {a.title} ({code(a.id)})
                </option>
              ))}
            </select>
          </label>
          {form.kind === 'transfer' ? (
            <label>
              To
              <select value={form.toAccount ?? ''} onChange={e => set('toAccount', e.target.value || null)} required>
                <option value="" disabled>
                  Choose…
                </option>
                {moneyAccounts.map(a => (
                  <option key={a.id} value={a.id} disabled={a.id === form.account}>
                    {a.title} ({code(a.id)})
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <label>
              {form.kind === 'debt' ? 'With whom' : form.kind === 'income' ? 'Payer' : 'Payee'}
              <input list="merchant-titles" autoComplete="off" value={form.payee} onChange={e => set('payee', e.target.value)} required={form.kind === 'debt'} />
            </label>
          )}
        </div>

        {form.kind === 'transfer' && toCode && fromCode !== toCode && (
          <label>
            Amount received
            <span className="with-suffix">
              <input inputMode="decimal" autoComplete="off" placeholder="0" value={form.toAmount} onChange={e => set('toAmount', e.target.value)} required />
              <span className="muted">{toCode}</span>
            </span>
          </label>
        )}

        {categorised && (
          <div className="field">
            <label>
              Category
              <select value={form.tag ?? ''} onChange={e => set('tag', e.target.value || null)}>
                <option value="">No category</option>
                {tagOptions.map(({ tag, child }) => (
                  <option key={tag.id} value={tag.id}>
                    {child ? ` ${tag.title}` : tag.title}
                  </option>
                ))}
              </select>
            </label>
            {suggested.length > 0 && (
              <div className="chips" aria-label="Recent categories">
                {suggested.map(id => (
                  <button type="button" key={id} className="chip" aria-pressed={form.tag === id} onClick={() => set('tag', id)}>
                    {tags.get(id)?.title}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="field">
          <label>
            Date
            <input type="date" value={form.date} onChange={e => set('date', e.target.value)} required />
          </label>
          <div className="chips">
            <button type="button" className="chip" aria-pressed={form.date === today} onClick={() => set('date', today)}>
              Today
            </button>
            <button type="button" className="chip" aria-pressed={form.date === addInterval(today, 'day', -1)} onClick={() => set('date', addInterval(today, 'day', -1))}>
              Yesterday
            </button>
          </div>
        </div>

        <label>
          Comment
          <input value={form.comment} onChange={e => set('comment', e.target.value)} />
        </label>

        {repeat && (
          <fieldset className="repeat">
            <label className="inline">
              <input type="checkbox" checked={repeat.on} onChange={e => setRepeat({ ...repeat, on: e.target.checked })} /> Repeat
            </label>
            {repeat.on && (
              <div className="row3">
                <label>
                  Every
                  <input type="number" min={1} max={99} value={repeat.step} onChange={e => setRepeat({ ...repeat, step: Math.max(1, Number(e.target.value) || 1) })} />
                </label>
                <label>
                  Unit
                  <select value={repeat.interval} onChange={e => setRepeat({ ...repeat, interval: e.target.value as RepeatInterval })}>
                    <option value="day">day(s)</option>
                    <option value="week">week(s)</option>
                    <option value="month">month(s)</option>
                    <option value="year">year(s)</option>
                  </select>
                </label>
                <label>
                  Until
                  <input type="date" value={repeat.endDate ?? ''} min={form.date} onChange={e => setRepeat({ ...repeat, endDate: e.target.value || null })} />
                </label>
              </div>
            )}
            {repeat.on && <p className="muted small">Plans the next year; ZenMoney keeps them as planned operations.</p>}
          </fieldset>
        )}

        {error && (
          <p className="bad" role="alert">
            {error}
          </p>
        )}
        <footer className="sheet-foot">
          {target.mode === 'edit' && (
            <button type="button" className="button danger" onClick={remove} disabled={busy}>
              Delete
            </button>
          )}
          <span className="muted small">⌘/Ctrl+Enter</span>
          <button className="button primary" disabled={busy}>
            {busy ? 'Saving…' : target.mode === 'confirm' ? 'Confirm' : target.mode === 'edit' ? 'Save' : 'Create'}
          </button>
        </footer>
        <datalist id="merchant-titles">
          {merchantTitles.map(t => (
            <option key={t} value={t} />
          ))}
        </datalist>
      </form>
    </dialog>
  )
}

/** Parents by title, each followed by its children. */
export function tagTree<T extends { id: string; title: string; parent: string | null }>(list: T[]): { tag: T; child: boolean }[] {
  const byTitle = (a: T, b: T) => a.title.localeCompare(b.title)
  const ids = new Set(list.map(t => t.id))
  const roots = list.filter(t => !t.parent || !ids.has(t.parent)).sort(byTitle)
  return roots.flatMap(p => [{ tag: p, child: false }, ...list.filter(c => c.parent === p.id).sort(byTitle).map(tag => ({ tag, child: true }))])
}
