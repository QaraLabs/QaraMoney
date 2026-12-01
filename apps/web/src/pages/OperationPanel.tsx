// Create / edit / copy / planned-item panel. Builds whole ZenMoney objects with @qaramoney/domain and saves them
// through the store (optimistic, then reconciled with the server's echo).
import {
  addInterval,
  buildRepeat,
  buildTransaction,
  formatMoney,
  formFrom,
  linkCandidates,
  localDate,
  planDeletion,
  planLegs,
  toUnits,
  transactionKind,
  weekday,
  type OperationForm,
  type Repeat,
  type RepeatInterval,
} from '@qaramoney/domain'
import type { DiffPayload, ReminderMarker, Transaction } from '@qaramoney/zenmoney-api'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useCollection, useList, useStore } from '../data/hooks.ts'

/** create with `copy`: the form starts as a copy of that operation, dated today. confirm: a planned item (marker). */
export type PanelTarget = { mode: 'create'; copy?: Transaction } | { mode: 'edit'; transaction: Transaction } | { mode: 'confirm'; marker: ReminderMarker }

const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']

const KINDS = [
  ['expense', 'Expense'],
  ['income', 'Income'],
  ['transfer', 'Transfer'],
  ['debt', 'Debt'],
] as const

export function OperationPanel({ target: initial, onClose }: { target: PanelTarget; onClose: () => void }) {
  const store = useStore()
  const accounts = useCollection('account')
  const tags = useCollection('tag')
  const merchants = useCollection('merchant')
  const instruments = useCollection('instrument')
  const transactions = useList('transaction')
  const markers = useList('reminderMarker')
  const user = useList('user')[0]
  const dialog = useRef<HTMLDialogElement>(null)
  const today = localDate()
  const [target, setTarget] = useState(initial)
  const titleOf = (merchant: string | null) => (merchant ? merchants.get(merchant)?.title : undefined)

  const [form, setForm] = useState<OperationForm>(() => {
    if (target.mode === 'edit') return formFrom(target.transaction, accounts, titleOf(target.transaction.merchant))
    if (target.mode === 'confirm') return { ...formFrom(target.marker, accounts, titleOf(target.marker.merchant)), date: today }
    if (target.copy) return { ...formFrom(target.copy, accounts, titleOf(target.copy.merchant)), date: today }
    const last = [...transactions].sort((a, b) => b.created - a.created).find(t => !t.deleted && accounts.get(t.outcomeAccount ?? '')?.type !== 'debt')
    const first = [...accounts.values()].find(a => !a.archive && a.type !== 'debt')
    return { kind: 'expense', amount: '', toAmount: '', account: last?.outcomeAccount ?? first?.id ?? '', toAccount: null, debt: 'lent', tag: null, payee: '', date: today, comment: '' }
  })
  const newRepeat = (): Repeat & { on: boolean } => ({ on: false, interval: 'month', step: 1, endDate: null, weekdays: [] })
  const [repeat, setRepeat] = useState<(Repeat & { on: boolean }) | null>(target.mode === 'create' ? newRepeat() : null)
  const [laterToo, setLaterToo] = useState(false)
  const [linkTo, setLinkTo] = useState('')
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

  const marker = target.mode === 'confirm' ? target.marker : null
  const [planDate, setPlanDate] = useState(marker?.date ?? today)
  const candidates = useMemo(() => (marker ? linkCandidates(marker, transactions, accounts).slice(0, 20) : []), [marker, transactions, accounts])

  /** Builds the payload (may throw a user-facing Error), saves it and closes the panel. */
  async function run(build: () => DiffPayload | null) {
    if (busy) return
    setError(null)
    try {
      if (!user) throw new Error('No ZenMoney user loaded yet; sync first.')
      const changes = build()
      if (!changes) return
      setBusy(true)
      await store.save(changes)
      dialog.current?.close()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setBusy(false)
    }
  }

  const build = (date = form.date) =>
    buildTransaction(
      { ...form, date },
      {
        user: user!.id,
        now: Math.floor(Date.now() / 1000),
        accounts,
        merchants: merchants.values(),
        ...(target.mode === 'edit' ? { base: target.transaction } : {}),
        ...(marker ? { reminderMarker: marker.id } : {}),
      },
    )

  function submit(e?: FormEvent) {
    e?.preventDefault()
    void run(() => {
      const transaction = build()
      if (repeat?.on) {
        const r = buildRepeat(transaction, repeat)
        return { transaction: [r.transaction], reminder: [r.reminder], reminderMarker: r.reminderMarker }
      }
      return { transaction: [transaction], ...(marker ? { reminderMarker: [{ ...marker, state: 'processed' }] } : {}) }
    })
  }

  // ZenMoney itself marks a linked reminderMarker `deleted` (the push echo brings it) and refuses to set it back to
  // `planned` or to take a fresh planned marker for that date (test account, 2026-12-01)
  const remove = () =>
    run(() => (target.mode === 'edit' && confirm('Delete this operation? It is marked deleted in ZenMoney.') ? { transaction: [{ ...target.transaction, deleted: true }] } : null))

  function copy() {
    if (target.mode !== 'edit') return
    setTarget({ mode: 'create', copy: target.transaction })
    setForm(f => ({ ...f, date: today }))
    setRepeat(newRepeat())
  }

  // ---- planned item ----
  const reminders = useCollection('reminder')
  const savePlan = () =>
    run(() => {
      const legs = planLegs(build())
      const reminder = laterToo ? reminders.get(marker!.reminder) : undefined
      const later = laterToo ? markers.filter(m => m.reminder === marker!.reminder && m.state === 'planned' && m.date > marker!.date) : []
      return {
        reminderMarker: [{ ...marker!, ...legs, date: planDate }, ...later.map(m => ({ ...m, ...legs }))],
        ...(reminder ? { reminder: [{ ...reminder, ...legs }] } : {}),
      }
    })
  // verified: ZenMoney keeps a marker's state 'deleted' on write; the reminder's other markers are untouched
  const skip = () => run(() => (confirm(`Skip the plan of ${marker!.date}? It no longer counts.`) ? { reminderMarker: [{ ...marker!, state: 'deleted' }] } : null))
  const deleteSeries = () =>
    run(() => {
      const planned = markers.filter(m => m.reminder === marker!.reminder && m.state === 'planned').length
      const msg = `Delete the whole repeating plan with its ${planned} planned operation(s)? Operations already recorded stay but lose their link to the plan. This cannot be undone.`
      return confirm(msg) ? planDeletion(marker!.reminder, markers, transactions, user!.id) : null
    })
  const link = () =>
    run(() => {
      const t = candidates.find(c => c.id === linkTo)
      if (!t) throw new Error('Choose an operation to link.')
      return { transaction: [{ ...t, reminderMarker: marker!.id }], reminderMarker: [{ ...marker!, state: 'processed' }] }
    })

  const title = target.mode === 'create' ? (target.copy ? 'Copy of operation' : 'New operation') : target.mode === 'edit' ? 'Edit operation' : 'Planned operation'
  return (
    <dialog ref={dialog} className="sheet" onClose={onClose} aria-label={title}>
      <form
        onSubmit={submit}
        onKeyDown={e => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit(e)
        }}
      >
        <header className="sheet-head">
          <h2>{title}</h2>
          <button type="button" className="button icon" aria-label="Close" onClick={() => dialog.current?.close()}>
            ×
          </button>
        </header>
        {marker && <p className="muted small">Planned for {marker.date}. "Done" records it as a fact on the date below and marks the plan processed.</p>}
        {target.mode === 'create' && target.copy && <p className="muted small">A new operation prefilled from the copied one; the original stays as it is.</p>}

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
            {repeat.on && repeat.interval === 'week' && (
              <div className="chips" role="group" aria-label="On weekdays">
                {WEEKDAYS.map((label, d) => {
                  const days = repeat.weekdays?.length ? repeat.weekdays : [weekday(form.date)]
                  const on = days.includes(d)
                  const next = on ? days.filter(x => x !== d) : [...days, d]
                  return (
                    <button type="button" key={d} className="chip" aria-pressed={on} disabled={on && days.length === 1} onClick={() => setRepeat({ ...repeat, weekdays: next })}>
                      {label}
                    </button>
                  )
                })}
              </div>
            )}
            {repeat.on && <p className="muted small">Plans the next year; ZenMoney keeps them as planned operations.</p>}
          </fieldset>
        )}

        {marker && (
          <fieldset className="repeat">
            <legend>Plan</legend>
            <div className="row2">
              <label>
                Planned for
                <input type="date" value={planDate} onChange={e => setPlanDate(e.target.value)} required />
              </label>
              <label className="inline">
                <input type="checkbox" checked={laterToo} onChange={e => setLaterToo(e.target.checked)} /> Also change later planned ones (not their dates)
              </label>
            </div>
            <div className="chips">
              <button type="button" className="button" onClick={savePlan} disabled={busy}>
                Save plan
              </button>
              <button type="button" className="button" onClick={skip} disabled={busy}>
                Skip this one
              </button>
              <button type="button" className="button danger" onClick={deleteSeries} disabled={busy}>
                Delete whole plan
              </button>
            </div>
            <div className="row2">
              <label>
                Already happened? Link to an operation
                <select value={linkTo} onChange={e => setLinkTo(e.target.value)}>
                  <option value="">{candidates.length ? 'Choose…' : 'No matching operations within 15 days'}</option>
                  {candidates.map(t => (
                    <option key={t.id} value={t.id}>
                      {t.date} · {formatMoney(toUnits(t.income || t.outcome), code(t.incomeAccount))} · {t.payee ?? t.comment ?? ''}
                    </option>
                  ))}
                </select>
              </label>
              <button type="button" className="button" onClick={link} disabled={busy || !linkTo}>
                Link
              </button>
            </div>
          </fieldset>
        )}

        {error && (
          <p className="bad" role="alert">
            {error}
          </p>
        )}
        <footer className="sheet-foot">
          {target.mode === 'edit' && (
            <>
              <button type="button" className="button danger" onClick={remove} disabled={busy}>
                Delete
              </button>
              <button type="button" className="button" onClick={copy} disabled={busy}>
                Copy
              </button>
            </>
          )}
          <span className="muted small">⌘/Ctrl+Enter</span>
          <button className="button primary" disabled={busy}>
            {busy ? 'Saving…' : marker ? 'Done' : target.mode === 'edit' ? 'Save' : 'Create'}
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
