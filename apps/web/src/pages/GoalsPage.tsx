// Goals: savings goals on accounts and monthly category limits, "pay yourself first" and a 50/30/20 check of the month.
// Stored as our own service reminder (packages/domain/src/goals.ts); the hidden lists in data/hooks.ts don't show it,
// so this file reads the store directly.
import {
  accountsBalance,
  addInterval,
  categorySpent,
  findGoals,
  formatMoney,
  goalsWrite,
  localDate,
  monthTotals,
  needsWantsSavings,
  parseAmount,
  payYourselfFirst,
  periodOf,
  savingsStatus,
  toDecimalString,
  type Goal,
  type GoalsData,
  type SavingsGoal,
  type Units,
} from '@qaramoney/domain'
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent } from 'react'
import { useCollection, useList, useStore } from '../data/hooks.ts'
import { dateFormat, errorText, t, useT } from '../i18n/index.ts'
import { Link } from '../router.tsx'
import './goals.css'
import './plans.css' // .progress
import { tagTree } from './OperationPanel.tsx'

const dayFormat = dateFormat({ day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
const day = (d: string) => dayFormat.format(new Date(`${d}T00:00:00Z`))

/** Goals with everything needed to show and save them. */
function useGoals() {
  const store = useStore()
  const reminders = useSyncExternalStore(store.subscribe, () => store.list('reminder'))
  const allAccounts = useSyncExternalStore(store.subscribe, () => store.get('account'))
  const accounts = useCollection('account')
  const transactions = useList('transaction')
  const instrumentsById = useCollection('instrument')
  const user = useList('user')[0]
  const found = useMemo(() => findGoals(reminders, allAccounts), [reminders, allAccounts])
  const instruments = useMemo(() => new Map([...instrumentsById.values()].map(i => [i.id, i])), [instrumentsById])
  const ready = user !== undefined && instruments.has(user.currency)
  const currency = ready ? user.currency : null
  const input = useMemo(() => (currency === null ? null : { accounts, transactions, instruments, currency }), [accounts, transactions, instruments, currency])
  const save = async (data: GoalsData) => {
    if (!user) throw new Error(t('err.noUser'))
    await store.save(goalsWrite(data, found, { user: user.id, currency: user.currency, now: Math.floor(Date.now() / 1000) }))
  }
  return { ...found, input, user, code: ready ? instruments.get(user.currency)?.shortTitle : undefined, save }
}

type Ctx = ReturnType<typeof useGoals>

function savingsOf(g: SavingsGoal, input: NonNullable<Ctx['input']>, today: string) {
  return savingsStatus(g, accountsBalance(g.accountIds, input), accountsBalance(g.accountIds, input, addInterval(today, 'month', -3)), today)
}

export function GoalsPage() {
  const ctx = useGoals()
  const tags = useCollection('tag')
  const today = localDate()
  const [editing, setEditing] = useState<Goal | 'new' | null>(null)
  useT()
  const { input, data, code, user } = ctx
  const period = periodOf(today, user?.monthStartDay ?? 1)
  const totals = useMemo(() => input && monthTotals(input, period), [input, period.start])
  if (!input || !totals) return <p className="muted">{t('loading')}</p>
  const money = (u: Units) => formatMoney(u, code)

  return (
    <section className="page goals">
      <div className="goals-head">
        <h1>{t('nav.goals')}</h1>
        <button className="button primary" onClick={() => setEditing('new')}>
          {t('goal.new')}
        </button>
      </div>

      {data.goals.length === 0 ? (
        <p className="muted goals-empty">{t('goal.empty')}</p>
      ) : (
        <ul className="goal-list">
          {data.goals.map(g => {
            if (g.kind === 'savings') {
              const s = savingsOf(g, input, today)
              return (
                <li key={g.id} className="goal">
                  <button className="goal-title" onClick={() => setEditing(g)}>
                    {g.title}
                  </button>
                  <span className="goal-amounts">
                    {money(s.saved)} <span className="muted">{t('plan.of')}</span> {money(g.target)}
                  </span>
                  <GoalBar percent={s.percent} />
                  <span className="goal-meta small muted">
                    <span>{s.left === 0 ? t('goal.reached') : t('goal.percent', { percent: s.percent })}</span>
                    {g.deadline && <span>{t('goal.until', { date: day(g.deadline) })}</span>}
                    {s.perMonth !== null && <span>{t('goal.perMonth', { amount: money(s.perMonth) })}</span>}
                    {s.left > 0 && <span>{s.eta ? t('goal.eta', { date: day(s.eta) }) : t('goal.noPace')}</span>}
                  </span>
                </li>
              )
            }
            const spent = categorySpent(g.tagId, totals.byTag, tags)
            const percent = g.monthlyTarget > 0 ? Math.floor((spent * 100) / g.monthlyTarget) : 100
            return (
              <li key={g.id} className="goal">
                <button className="goal-title" onClick={() => setEditing(g)}>
                  {g.title}
                </button>
                <span className="goal-amounts">
                  <span className={spent > g.monthlyTarget ? 'bad' : ''}>{money(spent)}</span> <span className="muted">{t('plan.of')}</span> {money(g.monthlyTarget)}
                </span>
                <GoalBar percent={percent} over={spent > g.monthlyTarget} />
                <span className="goal-meta small muted">
                  <span>{t('goal.categoryMeta', { category: tags.get(g.tagId)?.title ?? t('plan.unknownCategory') })}</span>
                  <span className={spent > g.monthlyTarget ? 'bad' : ''}>
                    {spent > g.monthlyTarget ? t('plan.overBy', { amount: money(spent - g.monthlyTarget) }) : t('plan.leftAmount', { amount: money(g.monthlyTarget - spent) })}
                  </span>
                </span>
              </li>
            )
          })}
        </ul>
      )}

      <div className="goal-cards">
        <PayYourselfFirst ctx={ctx} income={totals.income} outcome={totals.outcome} />
        <FiftyThirtyTwenty totals={totals} tags={tags} money={money} />
      </div>

      {editing && <GoalForm ctx={ctx} goal={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </section>
  )
}

function GoalBar({ percent, over }: { percent: number; over?: boolean }) {
  return (
    <span className={`progress${over ? ' over' : ''}`} role="progressbar" aria-valuenow={Math.min(percent, 100)} aria-valuemin={0} aria-valuemax={100}>
      <span className="done" style={{ width: `${Math.min(percent, 100)}%` }} />
    </span>
  )
}

function PayYourselfFirst({ ctx, income, outcome }: { ctx: Ctx; income: Units; outcome: Units }) {
  const pct = ctx.data.settings.payYourselfFirstPercent
  const [text, setText] = useState(String(pct || ''))
  const [error, setError] = useState<string | null>(null)
  const p = payYourselfFirst(income, outcome, pct)
  async function save() {
    const next = text.trim() === '' ? 0 : Number(text)
    if (!Number.isInteger(next) || next < 0 || next > 100) return setError(t('goal.badPercent'))
    setError(null)
    if (next === pct) return
    try {
      await ctx.save({ ...ctx.data, settings: { ...ctx.data.settings, payYourselfFirstPercent: next } })
    } catch (e) {
      setError(errorText(e))
    }
  }
  return (
    <div className="goal-card">
      <h2>{t('goal.pyf')}</h2>
      <label className="goal-pct">
        {t('goal.pyfLabel')}
        <span className="with-suffix">
          <input inputMode="numeric" value={text} placeholder="0" onChange={e => setText(e.target.value)} onBlur={save} onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()} />
          <span className="muted">%</span>
        </span>
      </label>
      {error && (
        <p className="bad small" role="alert">
          {error}
        </p>
      )}
      {pct > 0 && <p>{t('goal.pyfTarget', { amount: formatMoney(p.target, ctx.code) })}</p>}
      <p className="muted small">{p.rate === null ? t('goal.noIncome') : t('goal.pyfActual', { amount: formatMoney(p.saved, ctx.code), percent: p.rate })}</p>
    </div>
  )
}

function FiftyThirtyTwenty({ totals, tags, money }: { totals: Parameters<typeof needsWantsSavings>[0]; tags: Parameters<typeof needsWantsSavings>[1]; money: (u: Units) => string }) {
  const s = needsWantsSavings(totals, tags)
  const rows = [
    { key: 'needs', label: t('goal.needs'), units: s.needs, percent: s.percent.needs, aim: 50 },
    { key: 'wants', label: t('goal.wants'), units: s.wants, percent: s.percent.wants, aim: 30 },
    { key: 'savings', label: t('goal.savings'), units: s.savings, percent: s.percent.savings, aim: 20 },
  ]
  return (
    <div className="goal-card">
      <h2>{t('goal.rule')}</h2>
      {s.percent.needs === null ? (
        <p className="muted small">{t('goal.noIncome')}</p>
      ) : (
        <ul className="rule-rows">
          {rows.map(r => {
            const off = r.key === 'savings' ? r.percent! < r.aim : r.percent! > r.aim
            return (
              <li key={r.key}>
                <span>{r.label}</span>
                <span className="num">{money(r.units)}</span>
                <span className={off ? 'bad' : ''}>{t('goal.share', { percent: r.percent!, aim: r.aim })}</span>
              </li>
            )
          })}
        </ul>
      )}
      <p className="muted small">
        {t('goal.ruleHint')} <Link to="/settings/categories">{t('goal.ruleLink')}</Link>
      </p>
    </div>
  )
}

function GoalForm({ ctx, goal, onClose }: { ctx: Ctx; goal: Goal | null; onClose: () => void }) {
  const accounts = useList('account')
  const tags = useCollection('tag')
  const dialog = useRef<HTMLDialogElement>(null)
  const [kind, setKind] = useState<Goal['kind']>(goal?.kind ?? 'savings')
  const [title, setTitle] = useState(goal?.title ?? '')
  const [amount, setAmount] = useState(goal ? toDecimalString(goal.kind === 'savings' ? goal.target : goal.monthlyTarget) : '')
  const [deadline, setDeadline] = useState(goal?.kind === 'savings' ? (goal.deadline ?? '') : '')
  const [accountIds, setAccountIds] = useState<string[]>(goal?.kind === 'savings' ? goal.accountIds : [])
  const [tagId, setTagId] = useState(goal?.kind === 'category' ? goal.tagId : '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => dialog.current?.showModal(), [])
  const choices = accounts.filter(a => (!a.archive && a.type !== 'debt') || accountIds.includes(a.id))
  const categories = tagTree([...tags.values()].filter(x => x.id === tagId || (!x.archive && x.showOutcome !== false)))

  async function run(next: Goal[]) {
    setBusy(true)
    setError(null)
    try {
      await ctx.save({ ...ctx.data, goals: next })
      dialog.current?.close()
    } catch (e) {
      setError(errorText(e))
      setBusy(false)
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    const units = parseAmount(amount)
    if (!units) return setError(t('goal.badAmount'))
    if (!title.trim()) return setError(t('err.enterName'))
    const id = goal?.id ?? crypto.randomUUID()
    let next: Goal
    if (kind === 'savings') {
      if (accountIds.length === 0) return setError(t('goal.pickAccounts'))
      const balance = accountsBalance(accountIds, ctx.input!)
      // a new goal counts from today; changed accounts keep what was saved so far
      const old = goal?.kind === 'savings' ? goal : null
      const start = !old ? balance : old.accountIds.join() === accountIds.join() ? old.start : balance - (accountsBalance(old.accountIds, ctx.input!) - old.start)
      next = { kind, id, title: title.trim(), target: units, deadline: deadline || null, accountIds, start }
    } else {
      if (!tagId) return setError(t('goal.pickCategory'))
      next = { kind, id, title: title.trim(), tagId, monthlyTarget: units }
    }
    await run(goal ? ctx.data.goals.map(g => (g.id === goal.id ? next : g)) : [...ctx.data.goals, next])
  }

  const head = t(goal ? 'goal.edit' : 'goal.new')
  return (
    <dialog ref={dialog} className="sheet" onClose={onClose} aria-label={head}>
      <form onSubmit={submit}>
        <header className="sheet-head">
          <h2>{head}</h2>
          <button type="button" className="button icon" aria-label={t('close')} onClick={() => dialog.current?.close()}>
            ×
          </button>
        </header>
        {!goal && (
          <div className="segmented kinds" role="radiogroup" aria-label={t('goal.kind')}>
            {(['savings', 'category'] as const).map(k => (
              <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)}>
                {t(k === 'savings' ? 'goal.kind.savings' : 'goal.kind.category')}
              </button>
            ))}
          </div>
        )}
        <label>
          {t('name')}
          <input value={title} onChange={e => setTitle(e.target.value)} required maxLength={100} />
        </label>
        <div className="row2">
          <label>
            {t(kind === 'savings' ? 'goal.target' : 'goal.monthlyLimit')}
            <span className="with-suffix">
              <input inputMode="decimal" autoComplete="off" placeholder="0" value={amount} onChange={e => setAmount(e.target.value)} required />
              <span className="muted">{ctx.code}</span>
            </span>
          </label>
          {kind === 'savings' ? (
            <label>
              {t('goal.deadline')}
              <input type="date" value={deadline} onChange={e => setDeadline(e.target.value)} />
            </label>
          ) : (
            <label>
              {t('goal.category')}
              <select value={tagId} onChange={e => setTagId(e.target.value)} required>
                <option value="" />
                {categories.map(({ tag, child }) => (
                  <option key={tag.id} value={tag.id}>
                    {child ? '  ' : ''}
                    {tag.title}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        {kind === 'savings' && (
          <fieldset className="goal-accounts">
            <legend>{t('goal.accounts')}</legend>
            {choices.map(a => (
              <label key={a.id} className="inline">
                <input
                  type="checkbox"
                  checked={accountIds.includes(a.id)}
                  onChange={e => setAccountIds(ids => (e.target.checked ? [...ids, a.id] : ids.filter(x => x !== a.id)))}
                />
                {a.title}
              </label>
            ))}
            <span className="muted small">{t('goal.accountsHint')}</span>
          </fieldset>
        )}
        {error && (
          <p className="bad" role="alert">
            {error}
          </p>
        )}
        <footer className="sheet-foot">
          {goal && (
            <button
              type="button"
              className="button danger"
              disabled={busy}
              onClick={() => confirm(t('goal.deleteConfirm', { title: goal.title })) && run(ctx.data.goals.filter(g => g.id !== goal.id))}
            >
              {t('delete')}
            </button>
          )}
          <button className="button primary" disabled={busy}>
            {busy ? t('saving') : t(goal ? 'save' : 'create')}
          </button>
        </footer>
      </form>
    </dialog>
  )
}

/** Savings goals as chips with their progress, for the Plans header. */
export function GoalChips() {
  const ctx = useGoals()
  const today = localDate()
  useT()
  const savings = ctx.data.goals.filter((g): g is SavingsGoal => g.kind === 'savings')
  if (!ctx.input || savings.length === 0) return null
  return (
    <div className="chips goal-chips">
      {savings.map(g => (
        <Link key={g.id} to="/goals" className="chip">
          {g.title} · {t('goal.percent', { percent: savingsOf(g, ctx.input!, today).percent })}
        </Link>
      ))}
    </div>
  )
}
