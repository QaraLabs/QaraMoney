// Plans: category plan (ZenMoney `budget`) vs actual for one period, inline plan edit, and a category drawer with the
// period's operations and planned markers (confirm / skip). Maths in @qaramoney/domain (plans.ts).
import { buildBudget, budgetDate, formatMoney, localDate, monthPeriod, monthPlan, parseAmount, periodOf, planLine, shiftPeriod, shownAmount, toDecimalString, transactionKind, type PlanCell, type PlanMode, type Units } from '@qaramoney/domain'
import type { ReminderMarker, Tag, Transaction } from '@qaramoney/zenmoney-api'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useCollection, useList, useStore } from '../data/hooks.ts'
import { OperationPanel, tagTree, type PanelTarget } from './OperationPanel.tsx'
import './plans.css'

/** A line of the tree: one tag, a parent with its children rolled up, uncategorised (tag null) or transfers. */
interface Line {
  key: string
  title: string
  /** Tag whose budget the line edits; undefined = not editable (transfers). */
  tag?: string | null
  /** Tags whose operations belong to the line; null = uncategorised; 'transfer' = transfers line. */
  members: (string | null)[] | 'transfer'
  /** The edited tag's own cell (budget, markers) when it differs from the shown rollup. */
  own: PlanCell
  cell: PlanCell
  child?: boolean
}

const ZERO: PlanCell = { budget: 0, locked: false, plan: 0, actual: 0, planned: 0, markers: 0 }
const add = (a: PlanCell, b: PlanCell): PlanCell => ({ ...a, plan: a.plan + b.plan, actual: a.actual + b.actual, planned: a.planned + b.planned, markers: a.markers + b.markers })
const isEmpty = (c: PlanCell) => !c.plan && !c.actual && !c.planned && !c.locked
const monthFormat = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' })
const dayFormat = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' })
const day = (d: string) => dayFormat.format(new Date(`${d}T00:00:00Z`))

export function PlansPage() {
  const transactions = useList('transaction')
  const markers = useList('reminderMarker')
  const budgets = useList('budget')
  const accounts = useCollection('account')
  const tags = useCollection('tag')
  const instruments = useCollection('instrument')
  const user = useList('user')[0]
  const startDay = user?.monthStartDay ?? 1

  const [mode, setMode] = useState<PlanMode>('outcome')
  const [month, setMonth] = useState(() => periodOf(localDate(), startDay).month)
  const [showAll, setShowAll] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  const period = useMemo(() => monthPeriod(month, startDay), [month, startDay])
  const code = user ? instruments.get(String(user.currency))?.shortTitle : undefined

  const plan = useMemo(() => {
    if (!user) return null
    const numeric = new Map([...instruments.values()].map(i => [i.id, i]))
    return monthPlan({ transactions, markers, budgets, accounts, instruments: numeric, currency: user.currency }, period, mode)
  }, [transactions, markers, budgets, accounts, instruments, user, period, mode])

  const lines = useMemo(() => {
    if (!plan) return []
    const fits = (t: Tag) => (mode === 'income' ? t.showIncome : t.showOutcome) || (!t.showIncome && !t.showOutcome)
    const visible = (t: Tag) => t.id === open || !isEmpty(plan.byTag.get(t.id) ?? ZERO) || (showAll && !t.archive && fits(t))
    const all = [...tags.values()]
    const out: Line[] = []
    for (const { tag, child } of tagTree(all)) {
      const own = plan.byTag.get(tag.id) ?? ZERO
      if (child) {
        if (visible(tag)) out.push({ key: tag.id, title: tag.title, tag: tag.id, members: [tag.id], own, cell: own, child: true })
        continue
      }
      const kids = all.filter(c => c.parent === tag.id)
      const rollup = kids.reduce((s, k) => add(s, plan.byTag.get(k.id) ?? ZERO), own)
      if (visible(tag) || kids.some(visible)) out.push({ key: tag.id, title: tag.title, tag: tag.id, members: [tag.id, ...kids.map(k => k.id)], own, cell: rollup })
    }
    const none = plan.byTag.get(null)
    if (none && !isEmpty(none)) out.push({ key: 'none', title: 'No category', tag: null, members: [null], own: none, cell: none })
    // tags of other users or deleted tags still referenced by budgets/operations
    for (const [id, c] of plan.byTag) if (id && !tags.has(id) && !isEmpty(c)) out.push({ key: id, title: 'Unknown category', tag: id, members: [id], own: c, cell: c })
    return out
  }, [plan, tags, mode, showAll, open])

  const transfersLine: Line | null = plan && !isEmpty(plan.transfers)
    ? { key: 'transfer', title: mode === 'outcome' ? 'To savings, loans and debts' : 'From savings, loans and debts', members: 'transfer', own: plan.transfers, cell: plan.transfers }
    : null
  const selected = open === 'transfer' ? transfersLine : lines.find(l => l.key === open)
  const total = plan?.total ?? ZERO

  return (
    <section className="page plans">
      <div className="plans-head">
        <h1>Plans</h1>
        <div className="segmented tabs" role="tablist" aria-label="Plan">
          {(['outcome', 'income'] as const).map(m => (
            <button key={m} role="tab" aria-selected={mode === m} onClick={() => setMode(m)}>
              {m === 'outcome' ? 'Expenses' : 'Income'}
            </button>
          ))}
        </div>
        <div className="month-picker">
          <button className="button icon" aria-label="Previous month" onClick={() => setMonth(shiftPeriod(period, -1, startDay).month)}>
            ‹
          </button>
          <span>
            <strong>{monthFormat.format(new Date(`${budgetDate(period)}T00:00:00Z`))}</strong>
            {startDay !== 1 && <span className="muted small"> {day(period.start)} – {day(shiftDay(period.end, -1))}</span>}
          </span>
          <button className="button icon" aria-label="Next month" onClick={() => setMonth(shiftPeriod(period, 1, startDay).month)}>
            ›
          </button>
        </div>
      </div>

      <div className="plan-summary">
        <Stat label="Plan" units={total.plan} code={code} />
        <Stat label={mode === 'outcome' ? 'Spent' : 'Received'} units={total.actual} code={code} />
        <Stat label={total.plan - total.actual < 0 ? 'Over plan' : 'Left'} units={total.plan - total.actual} code={code} bad={total.plan - total.actual < 0} />
        <Stat label="Still planned" units={total.planned} code={code} />
      </div>

      {!plan ? (
        <p className="muted">Loading…</p>
      ) : (
        <ul className="plan-list">
          {lines.map(l => (
            <PlanRow key={l.key} line={l} code={code} onOpen={() => setOpen(l.key)} mode={mode} period={period} />
          ))}
          {transfersLine && <PlanRow line={transfersLine} code={code} onOpen={() => setOpen('transfer')} mode={mode} period={period} />}
          {lines.length === 0 && !transfersLine && <li className="muted plan-empty">Nothing planned or spent in this period.</li>}
        </ul>
      )}
      <button className="button link plans-all" onClick={() => setShowAll(v => !v)}>
        {showAll ? 'Hide categories without plan' : 'Show all categories'}
      </button>

      {selected && <PlanDrawer line={selected} mode={mode} period={period} code={code} onClose={() => setOpen(null)} transactions={transactions} markers={markers} />}
    </section>
  )
}

function shiftDay(date: string, n: number) {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

function Stat({ label, units, code, bad }: { label: string; units: Units; code: string | undefined; bad?: boolean }) {
  return (
    <div className="stat">
      <span className={`stat-value${bad ? ' bad' : ''}`}>{formatMoney(units, code)}</span>
      <span className="muted small">{label}</span>
    </div>
  )
}

function Progress({ cell }: { cell: PlanCell }) {
  const over = cell.actual > cell.plan
  const done = cell.plan > 0 ? Math.min(100, (cell.actual / cell.plan) * 100) : cell.actual > 0 ? 100 : 0
  const planned = cell.plan > 0 ? Math.min(100 - done, (cell.planned / cell.plan) * 100) : 0
  return (
    <span className={`progress${over ? ' over' : ''}`} aria-hidden>
      <span className="done" style={{ width: `${done}%` }} />
      <span className="planned" style={{ width: `${planned}%` }} />
    </span>
  )
}

interface EditProps {
  line: Line
  mode: PlanMode
  period: ReturnType<typeof periodOf>
}

function PlanRow({ line, code, onOpen, ...edit }: EditProps & { code: string | undefined; onOpen: () => void }) {
  const c = line.cell
  const left = c.plan - c.actual
  const noPlan = c.plan === 0 && !line.own.locked
  // a parent with children shows the rollup; its own plan is edited in the drawer
  const inline = line.members !== 'transfer' && line.members.length === 1
  return (
    <li className={`plan-row${line.child ? ' child' : ''}`}>
      <button className="plan-title" onClick={onOpen}>
        {line.title}
      </button>
      <span className="plan-amounts">
        <span className={left < 0 && !noPlan ? 'bad' : ''}>{formatMoney(c.actual, code)}</span>
        <span className="muted">{noPlan ? ' · ' : ' of '}</span>
        {inline ? <PlanInput {...edit} line={line} code={code} /> : <span className={noPlan ? 'muted' : ''}>{noPlan ? 'no plan' : formatMoney(c.plan, code)}</span>}
      </span>
      {!noPlan && <Progress cell={c} />}
      <span className="plan-meta small">
        {!noPlan ? <span className={left < 0 ? 'bad' : 'muted'}>{left < 0 ? `${formatMoney(-left, code)} over` : `${formatMoney(left, code)} left`}</span> : <span />}
        {c.planned > 0 && <span className="muted">{formatMoney(c.planned, code)} still planned</span>}
      </span>
    </li>
  )
}

/** The plan amount; click to edit. Enter saves, Escape cancels, an empty field clears the budget. */
function PlanInput({ line, mode, period, code }: EditProps & { code: string | undefined }) {
  const store = useStore()
  const budgets = useCollection('budget')
  const user = useList('user')[0]
  const [text, setText] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => input.current?.select(), [text === null])
  const own = line.own
  // the rollup minus the edited tag's own plan: children of a parent
  const others = line.cell.plan - own.plan

  async function save() {
    if (text === null || !user || line.tag === undefined) return
    const raw = text.trim()
    const typed = raw === '' ? null : parseAmount(raw)
    if (raw !== '' && typed === null) return setError('Not a number')
    setText(null)
    const target = typed === null ? null : typed - others
    if (target !== null && target < 0) return setError('Lower than the subcategories’ plans')
    if (target === null ? !own.budget && !own.locked : target === own.plan) return
    const existing = budgets.get(`${line.tag ?? 'null'}#${budgetDate(period)}`)
    const row = buildBudget(existing, { user: user.id, tag: line.tag, period, mode, plan: target, markers: own.markers, now: Math.floor(Date.now() / 1000) })
    setError(null)
    try {
      await store.save({ budget: [row] })
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  if (text === null)
    return (
      <>
        <button className="plan-value" title="Edit plan" onClick={() => setText(line.cell.plan ? toDecimalString(line.cell.plan) : '')}>
          {line.cell.plan || line.own.locked ? formatMoney(line.cell.plan, code) : 'set plan'}
        </button>
        {error && (
          <span className="bad small" role="alert">
            {' '}
            {error}
          </span>
        )}
      </>
    )
  return (
    <input
      ref={input}
      className="plan-input"
      inputMode="decimal"
      aria-label={`Plan for ${line.title}`}
      placeholder="no plan"
      value={text}
      onChange={e => setText(e.target.value)}
      onBlur={save}
      onKeyDown={e => {
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key === 'Escape') {
          e.preventDefault() // keep the drawer open
          setText(null)
        }
      }}
    />
  )
}

function PlanDrawer({
  line,
  mode,
  period,
  code,
  onClose,
  transactions,
  markers,
}: EditProps & { code: string | undefined; onClose: () => void; transactions: readonly Transaction[]; markers: readonly ReminderMarker[] }) {
  const store = useStore()
  const accounts = useCollection('account')
  const tags = useCollection('tag')
  const instruments = useCollection('instrument')
  const dialog = useRef<HTMLDialogElement>(null)
  const [panel, setPanel] = useState<PanelTarget | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => dialog.current?.showModal(), [])

  const belongs = (op: Transaction | ReminderMarker) => {
    const where = planLine(op, accounts, mode)
    return line.members === 'transfer' ? where === 'transfer' : where === 'tag' && line.members.includes(op.tag?.[0] ?? null)
  }
  const inPeriod = (d: string) => d >= period.start && d < period.end
  const done = transactions.filter(t => !t.deleted && inPeriod(t.date) && belongs(t)).sort((a, b) => (a.date < b.date ? 1 : -1))
  const planned = markers.filter(m => m.state === 'planned' && inPeriod(m.date) && belongs(m)).sort((a, b) => (a.date < b.date ? -1 : 1))
  const c = line.cell
  const left = c.plan - c.actual
  const hasKids = line.members !== 'transfer' && line.members.length > 1

  async function skip(m: ReminderMarker) {
    if (!confirm(`Skip the plan of ${day(m.date)}? It stays in ZenMoney as deleted and no longer counts.`)) return
    setError(null)
    try {
      // verified: ZenMoney keeps state 'deleted' on write (test account); the reminder's other markers are untouched
      await store.save({ reminderMarker: [{ ...m, state: 'deleted' }] })
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  const op = (op: Transaction | ReminderMarker) => {
    const shown = shownAmount(op, transactionKind(op, accounts), accounts)
    const tag = op.tag?.[0] ? tags.get(op.tag[0])?.title : undefined
    return (
      <>
        <span className="muted">{day(op.date)}</span>
        <span className="op-what">{[hasKids || line.members === 'transfer' ? tag : null, op.payee, op.comment].filter(Boolean).join(' · ') || '—'}</span>
        <span className="num">{formatMoney(shown.units, instruments.get(String(shown.instrument))?.shortTitle)}</span>
      </>
    )
  }

  // the operation panel is a sibling: React would bubble its close event into this dialog's onClose
  return (
    <>
      <dialog ref={dialog} className="sheet" onClose={onClose} aria-label={line.title}>
        <div className="sheet-body">
          <header className="sheet-head">
            <h2>{line.title}</h2>
            <button type="button" className="button icon" aria-label="Close" onClick={() => dialog.current?.close()}>
              ×
            </button>
          </header>
          <div className="plan-summary compact">
            <div className="stat">
              {line.tag !== undefined ? <PlanInput line={line} mode={mode} period={period} code={code} /> : <span className="stat-value">{formatMoney(c.plan, code)}</span>}
              <span className="muted small">{line.members === 'transfer' ? 'Plan (confirmed plans)' : 'Plan'}</span>
            </div>
            <Stat label={mode === 'outcome' ? 'Spent' : 'Received'} units={c.actual} code={code} />
            <Stat label={left < 0 ? 'Over plan' : 'Left'} units={left} code={code} bad={left < 0} />
          </div>
          {hasKids && <p className="muted small">The plan includes subcategories ({formatMoney(c.plan - line.own.plan, code)}); editing changes {line.title} itself.</p>}
          {line.own.locked && <p className="muted small">Fixed plan: planned operations do not add to it.</p>}
          {error && (
            <p className="bad small" role="alert">
              {error}
            </p>
          )}

          <h3>Still planned</h3>
          {planned.length === 0 ? (
            <p className="muted small">No planned operations left in this period.</p>
          ) : (
            <ul className="drawer-ops">
              {planned.map(m => (
                <li key={m.id} className="planned">
                  {op(m)}
                  <span className="drawer-actions">
                    <button className="button" onClick={() => setPanel({ mode: 'confirm', marker: m })}>
                      Confirm
                    </button>
                    <button className="button" onClick={() => skip(m)}>
                      Skip
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          )}

          <h3>Done</h3>
          {done.length === 0 ? (
            <p className="muted small">No operations in this period.</p>
          ) : (
            <ul className="drawer-ops">
              {done.map(t => (
                <li key={t.id}>
                  <button className="op-open" onClick={() => setPanel({ mode: 'edit', transaction: t })}>
                    {op(t)}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </dialog>
      {panel && <OperationPanel target={panel} onClose={() => setPanel(null)} />}
    </>
  )
}
