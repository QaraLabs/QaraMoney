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
import { dateFormat, errorText, useT } from '../i18n/index.ts'

/** create with `copy`: the form starts as a copy of that operation, dated today. confirm: a planned item (marker). */
export type PanelTarget = { mode: 'create'; copy?: Transaction } | { mode: 'edit'; transaction: Transaction } | { mode: 'confirm'; marker: ReminderMarker }

const weekdayName = dateFormat({ weekday: 'short', timeZone: 'UTC' })
// 2024-01-01 is a Monday; domain weekdays count from Monday = 0
const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6].map(d => () => weekdayName.format(Date.UTC(2024, 0, 1 + d)))
const dayFormat = dateFormat({ day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

const KINDS = ['expense', 'income', 'transfer', 'debt'] as const

export function OperationPanel({ target: initial, onClose }: { target: PanelTarget; onClose: () => void }) {
  const store = useStore()
  const accounts = useCollection('account')
  const tags = useCollection('tag')
  const merchants = useCollection('merchant')
  const instruments = useCollection('instrument')
  const transactions = useList('transaction')
  const markers = useList('reminderMarker')
  const user = useList('user')[0]
  const t = useT()
  const dialog = useRef<HTMLDialogElement>(null)
  const today = localDate()
  const [target, setTarget] = useState(initial)
  const titleOf = (merchant: string | null) => (merchant ? merchants.get(merchant)?.title : undefined)

  const [form, setForm] = useState<OperationForm>(() => {
    if (target.mode === 'edit') return formFrom(target.transaction, accounts, titleOf(target.transaction.merchant))
    if (target.mode === 'confirm') return { ...formFrom(target.marker, accounts, titleOf(target.marker.merchant)), date: today }
    if (target.copy) return { ...formFrom(target.copy, accounts, titleOf(target.copy.merchant)), date: today }
    const last = [...transactions].sort((a, b) => b.created - a.created).find(x => !x.deleted && accounts.get(x.outcomeAccount ?? '')?.type !== 'debt')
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
    const fits = (x: { showIncome: boolean; showOutcome: boolean }) => (form.kind === 'income' ? x.showIncome : x.showOutcome) || (!x.showIncome && !x.showOutcome)
    return tagTree([...tags.values()].filter(x => x.id === form.tag || (!x.archive && fits(x))))
  }, [tags, form.kind, form.tag])
  // the categories last used for this kind, newest first
  const suggested = useMemo(() => {
    const seen = new Set<string>()
    for (const x of [...transactions].sort((a, b) => b.changed - a.changed)) {
      const tag = x.tag?.[0]
      if (seen.size >= 5) break
      if (!x.deleted && tag && tags.has(tag) && !tags.get(tag)!.archive && transactionKind(x, accounts) === form.kind) seen.add(tag)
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
      if (!user) throw new Error(t('err.noUser'))
      const changes = build()
      if (!changes) return
      setBusy(true)
      await store.save(changes)
      dialog.current?.close()
    } catch (err) {
      setError(errorText(err))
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
    run(() => (target.mode === 'edit' && confirm(t('op.deleteConfirm')) ? { transaction: [{ ...target.transaction, deleted: true }] } : null))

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
  const skip = () => run(() => (confirm(t('op.skipConfirm', { date: dayFormat.format(new Date(`${marker!.date}T00:00:00Z`)) })) ? { reminderMarker: [{ ...marker!, state: 'deleted' }] } : null))
  const deleteSeries = () =>
    run(() => {
      const planned = markers.filter(m => m.reminder === marker!.reminder && m.state === 'planned').length
      const msg = t('op.deleteSeries', { ops: t('n.planned', { count: planned }) })
      return confirm(msg) ? planDeletion(marker!.reminder, markers, transactions, user!.id) : null
    })
  const link = () =>
    run(() => {
      const op = candidates.find(c => c.id === linkTo)
      if (!op) throw new Error(t('op.chooseLink'))
      return { transaction: [{ ...op, reminderMarker: marker!.id }], reminderMarker: [{ ...marker!, state: 'processed' }] }
    })

  const title = t(target.mode === 'create' ? (target.copy ? 'op.copyTitle' : 'shell.newOperation') : target.mode === 'edit' ? 'op.edit' : 'op.planned')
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
          <button type="button" className="button icon" aria-label={t('close')} onClick={() => dialog.current?.close()}>
            ×
          </button>
        </header>
        {marker && <p className="muted small">{t('op.plannedFor', { date: dayFormat.format(new Date(`${marker.date}T00:00:00Z`)) })}</p>}
        {target.mode === 'create' && target.copy && <p className="muted small">{t('op.copyNote')}</p>}

        <div className="segmented kinds" role="radiogroup" aria-label={t('op.type')}>
          {KINDS.map(k => (
            <button type="button" key={k} role="radio" aria-checked={form.kind === k} onClick={() => set('kind', k)}>
              {t(`kind.${k}`)}
            </button>
          ))}
        </div>

        <label>
          {t(form.kind === 'transfer' ? 'op.amountSent' : 'op.amount')}
          <span className="with-suffix">
            <input inputMode="decimal" autoComplete="off" placeholder="0" value={form.amount} onChange={e => set('amount', e.target.value)} required />
            <span className="muted">{fromCode}</span>
          </span>
        </label>

        {form.kind === 'debt' && (
          <div className="segmented" role="radiogroup" aria-label={t('op.direction')}>
            <button type="button" role="radio" aria-checked={form.debt === 'lent'} onClick={() => set('debt', 'lent')}>
              {t('op.lent')}
            </button>
            <button type="button" role="radio" aria-checked={form.debt === 'borrowed'} onClick={() => set('debt', 'borrowed')}>
              {t('op.borrowed')}
            </button>
          </div>
        )}

        <div className="row2">
          <label>
            {t(form.kind === 'transfer' ? 'op.from' : 'op.account')}
            <select value={form.account} onChange={e => set('account', e.target.value)} required>
              <option value="" disabled>
                {t('op.choose')}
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
              {t('op.to')}
              <select value={form.toAccount ?? ''} onChange={e => set('toAccount', e.target.value || null)} required>
                <option value="" disabled>
                  {t('op.choose')}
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
              {t(form.kind === 'debt' ? 'op.withWhom' : form.kind === 'income' ? 'op.payer' : 'op.payee')}
              <input list="merchant-titles" autoComplete="off" value={form.payee} onChange={e => set('payee', e.target.value)} required={form.kind === 'debt'} />
            </label>
          )}
        </div>

        {form.kind === 'transfer' && toCode && fromCode !== toCode && (
          <label>
            {t('op.received')}
            <span className="with-suffix">
              <input inputMode="decimal" autoComplete="off" placeholder="0" value={form.toAmount} onChange={e => set('toAmount', e.target.value)} required />
              <span className="muted">{toCode}</span>
            </span>
          </label>
        )}

        {categorised && (
          <div className="field">
            <label>
              {t('op.category')}
              <select value={form.tag ?? ''} onChange={e => set('tag', e.target.value || null)}>
                <option value="">{t('noCategory')}</option>
                {tagOptions.map(({ tag, child }) => (
                  <option key={tag.id} value={tag.id}>
                    {child ? ` ${tag.title}` : tag.title}
                  </option>
                ))}
              </select>
            </label>
            {suggested.length > 0 && (
              <div className="chips" aria-label={t('op.recent')}>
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
            {t('date')}
            <input type="date" value={form.date} onChange={e => set('date', e.target.value)} required />
          </label>
          <div className="chips">
            <button type="button" className="chip" aria-pressed={form.date === today} onClick={() => set('date', today)}>
              {t('op.today')}
            </button>
            <button type="button" className="chip" aria-pressed={form.date === addInterval(today, 'day', -1)} onClick={() => set('date', addInterval(today, 'day', -1))}>
              {t('op.yesterday')}
            </button>
          </div>
        </div>

        <label>
          {t('op.comment')}
          <input value={form.comment} onChange={e => set('comment', e.target.value)} />
        </label>

        {repeat && (
          <fieldset className="repeat">
            <label className="inline">
              <input type="checkbox" checked={repeat.on} onChange={e => setRepeat({ ...repeat, on: e.target.checked })} /> {t('op.repeat')}
            </label>
            {repeat.on && (
              <div className="row3">
                <label>
                  {t('op.every')}
                  <input type="number" min={1} max={99} value={repeat.step} onChange={e => setRepeat({ ...repeat, step: Math.max(1, Number(e.target.value) || 1) })} />
                </label>
                <label>
                  {t('op.unit')}
                  <select value={repeat.interval} onChange={e => setRepeat({ ...repeat, interval: e.target.value as RepeatInterval })}>
                    <option value="day">{t('rep.day')}</option>
                    <option value="week">{t('rep.week')}</option>
                    <option value="month">{t('rep.month')}</option>
                    <option value="year">{t('rep.year')}</option>
                  </select>
                </label>
                <label>
                  {t('op.until')}
                  <input type="date" value={repeat.endDate ?? ''} min={form.date} onChange={e => setRepeat({ ...repeat, endDate: e.target.value || null })} />
                </label>
              </div>
            )}
            {repeat.on && repeat.interval === 'week' && (
              <div className="chips" role="group" aria-label={t('op.weekdays')}>
                {WEEKDAYS.map((label, d) => {
                  const days = repeat.weekdays?.length ? repeat.weekdays : [weekday(form.date)]
                  const on = days.includes(d)
                  const next = on ? days.filter(x => x !== d) : [...days, d]
                  return (
                    <button type="button" key={d} className="chip" aria-pressed={on} disabled={on && days.length === 1} onClick={() => setRepeat({ ...repeat, weekdays: next })}>
                      {label()}
                    </button>
                  )
                })}
              </div>
            )}
            {repeat.on && <p className="muted small">{t('op.repeatNote')}</p>}
          </fieldset>
        )}

        {marker && (
          <fieldset className="repeat">
            <legend>{t('op.plan')}</legend>
            <div className="row2">
              <label>
                {t('op.plannedForLabel')}
                <input type="date" value={planDate} onChange={e => setPlanDate(e.target.value)} required />
              </label>
              <label className="inline">
                <input type="checkbox" checked={laterToo} onChange={e => setLaterToo(e.target.checked)} /> {t('op.laterToo')}
              </label>
            </div>
            <div className="chips">
              <button type="button" className="button" onClick={savePlan} disabled={busy}>
                {t('op.savePlan')}
              </button>
              <button type="button" className="button" onClick={skip} disabled={busy}>
                {t('op.skip')}
              </button>
              <button type="button" className="button danger" onClick={deleteSeries} disabled={busy}>
                {t('op.deleteWhole')}
              </button>
            </div>
            <div className="row2">
              <label>
                {t('op.linkLabel')}
                <select value={linkTo} onChange={e => setLinkTo(e.target.value)}>
                  <option value="">{candidates.length ? t('op.choose') : t('op.noCandidates')}</option>
                  {candidates.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.date} · {formatMoney(toUnits(c.income || c.outcome), code(c.incomeAccount))} · {c.payee ?? c.comment ?? ''}
                    </option>
                  ))}
                </select>
              </label>
              <button type="button" className="button" onClick={link} disabled={busy || !linkTo}>
                {t('op.link')}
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
                {t('delete')}
              </button>
              <button type="button" className="button" onClick={copy} disabled={busy}>
                {t('op.copy')}
              </button>
            </>
          )}
          <span className="muted small">⌘/Ctrl+Enter</span>
          <button className="button primary" disabled={busy}>
            {busy ? t('saving') : t(marker ? 'op.done' : target.mode === 'edit' ? 'save' : 'create')}
          </button>
        </footer>
        <datalist id="merchant-titles">
          {merchantTitles.map(m => (
            <option key={m} value={m} />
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
