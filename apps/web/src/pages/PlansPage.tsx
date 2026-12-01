// Plans: category plan (ZenMoney `budget`) vs actual for one period with safe-to-spend, free money at the end and a
// cashflow chart; a category drawer with the period's operations and planned markers (confirm / skip); and a year
// table of budgets with copy and quick fill. Maths in @qaramoney/domain (plans.ts).
import {
  buildBudget,
  budgetDate,
  copyBudgets,
  daysBetween,
  formatMoney,
  localDate,
  monthPeriod,
  monthPlan,
  parseAmount,
  periodCashflow,
  periodOf,
  planLine,
  presetPlan,
  shiftPeriod,
  shownAmount,
  toDecimalString,
  transactionKind,
  TRANSFER_LINES,
  type FillPreset,
  type MonthPlan,
  type Period,
  type PeriodCashflow,
  type PlanCell,
  type PlanInput as PlanData,
  type PlanMode,
  type TransferLine,
  type Units,
} from '@qaramoney/domain'
import type { ReminderMarker, Tag, Transaction } from '@qaramoney/zenmoney-api'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Columns } from '../components/charts/Columns.tsx'
import { useCollection, useList, useStore } from '../data/hooks.ts'
import { Link } from '../router.tsx'
import { OperationPanel, tagTree, type PanelTarget } from './OperationPanel.tsx'
import './plans.css'

/** A line of the tree: a tag (a parent stands for its whole group), uncategorised (tag null) or a transfer line. */
interface LineDef {
  key: string
  title: string
  /** Tag whose budget the line edits; undefined = not editable (transfer lines). */
  tag?: string | null
  /** Tags whose operations belong to the line (null = uncategorised), or a transfer line. */
  members: (string | null)[] | TransferLine
  child?: boolean
}

interface Line extends LineDef {
  /** The edited tag's own cell: tells whether it has a budget row. */
  own: PlanCell
  /** What the line shows: the whole group for a parent. */
  cell: PlanCell
}

const ZERO: PlanCell = { budget: 0, locked: false, plan: 0, actual: 0, planned: 0, markers: 0 }
const isEmpty = (c: PlanCell) => !c.plan && !c.actual && !c.planned && !c.locked
const TRANSFER_TITLES: Record<PlanMode, Record<TransferLine, string>> = {
  outcome: { savings: 'Savings', credits: 'Credits and credit cards', debts: 'Debts' },
  income: { savings: 'From savings', credits: 'From credits and credit cards', debts: 'Debts' },
}
const PRESETS: { id: FillPreset; label: string }[] = [
  { id: 'last', label: 'Previous month’s actual' },
  { id: 'avg3', label: 'Average of 3 months' },
  { id: 'avg6', label: 'Average of 6 months' },
  { id: 'avg12', label: 'Average of 12 months' },
  { id: 'cover', label: 'Cover the overspend' },
]
const PLANNED_KEY = 'qaramoney.plans.includePlanned'
const monthFormat = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' })
const shortMonth = new Intl.DateTimeFormat(undefined, { month: 'short', timeZone: 'UTC' })
const dayFormat = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' })
const day = (d: string) => dayFormat.format(new Date(`${d}T00:00:00Z`))
const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e))

function withCells(def: LineDef, plan: MonthPlan): Line {
  if (typeof def.members === 'string') return { ...def, own: plan.transfers[def.members], cell: plan.transfers[def.members] }
  const own = plan.byTag.get(def.tag ?? null) ?? ZERO
  return { ...def, own, cell: (def.tag && plan.groups.get(def.tag)) || own }
}

/** Tag lines in tree order: tags with data (`has`) or shown anyway (`extra`), then uncategorised and unknown tags. */
function lineDefs(tags: ReadonlyMap<string, Tag>, plans: readonly MonthPlan[], extra: (t: Tag) => boolean): LineDef[] {
  const has = (id: string | null) => plans.some(p => !isEmpty(p.byTag.get(id) ?? ZERO))
  const visible = (t: Tag) => has(t.id) || extra(t)
  const all = [...tags.values()]
  const out: LineDef[] = []
  for (const { tag, child } of tagTree(all)) {
    if (child) {
      if (visible(tag)) out.push({ key: tag.id, title: tag.title, tag: tag.id, members: [tag.id], child: true })
      continue
    }
    const kids = all.filter(c => c.parent === tag.id)
    if (visible(tag) || kids.some(visible)) out.push({ key: tag.id, title: tag.title, tag: tag.id, members: [tag.id, ...kids.map(k => k.id)] })
  }
  if (has(null)) out.push({ key: 'none', title: 'No category', tag: null, members: [null] })
  // tags of other users or deleted tags still referenced by budgets/operations
  const unknown = new Set(plans.flatMap(p => [...p.byTag.keys()]).filter(id => id && !tags.has(id)) as string[])
  for (const id of unknown) if (has(id)) out.push({ key: id, title: 'Unknown category', tag: id, members: [id] })
  return out
}

export function PlansPage() {
  const transactions = useList('transaction')
  const markers = useList('reminderMarker')
  const budgets = useList('budget')
  const accounts = useCollection('account')
  const tags = useCollection('tag')
  const instruments = useCollection('instrument')
  const user = useList('user')[0]
  const startDay = user?.monthStartDay ?? 1
  const today = localDate()

  const [mode, setMode] = useState<PlanMode>('outcome')
  const [view, setView] = useState<'month' | 'year'>('month')
  const [month, setMonth] = useState(() => periodOf(today, startDay).month)
  const [showAll, setShowAll] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  const [settings, setSettings] = useState(false)
  const [includePlanned, setIncludePlanned] = useState(() => localStorage.getItem(PLANNED_KEY) !== 'false')
  const period = useMemo(() => monthPeriod(month, startDay), [month, startDay])
  const code = user ? instruments.get(String(user.currency))?.shortTitle : undefined

  const data = useMemo((): PlanData | null => {
    if (!user) return null
    const numeric = new Map([...instruments.values()].map(i => [i.id, i]))
    return { transactions, markers, budgets, accounts, tags, instruments: numeric, currency: user.currency, includePlanned }
  }, [transactions, markers, budgets, accounts, tags, instruments, user, includePlanned])
  const plans = useMemo(() => data && { outcome: monthPlan(data, period, 'outcome'), income: monthPlan(data, period, 'income') }, [data, period])
  const cashflow = useMemo(() => data && periodCashflow({ ...data, accounts }, period, today), [data, accounts, period, today])
  const plan = plans?.[mode]

  const fits = (t: Tag) => !t.archive && ((mode === 'income' ? t.showIncome : t.showOutcome) || (!t.showIncome && !t.showOutcome))
  const lines = useMemo(() => (plan ? lineDefs(tags, [plan], t => t.id === open || (showAll && fits(t))).map(d => withCells(d, plan)) : []), [plan, tags, showAll, open, mode])
  const transferLines = plan ? TRANSFER_LINES.map(k => withCells({ key: k, title: TRANSFER_TITLES[mode][k], members: k }, plan)).filter(l => !isEmpty(l.cell)) : []
  const selected = [...lines, ...transferLines].find(l => l.key === open)
  const total = plan?.total ?? ZERO
  const edit = { mode, period, includePlanned }

  const yearShift = (delta: number) => setMonth(shiftPeriod(period, delta, startDay).month)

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
        <div className="segmented tabs" role="tablist" aria-label="View">
          {(['month', 'year'] as const).map(v => (
            <button key={v} role="tab" aria-selected={view === v} onClick={() => setView(v)}>
              {v === 'month' ? 'Month' : 'Year'}
            </button>
          ))}
        </div>
        <div className="month-picker">
          <button className="button icon" aria-label={view === 'year' ? 'Previous year' : 'Previous month'} onClick={() => yearShift(view === 'year' ? -12 : -1)}>
            ‹
          </button>
          <span>
            <strong>{view === 'year' ? month.slice(0, 4) : monthFormat.format(new Date(`${budgetDate(period)}T00:00:00Z`))}</strong>
            {view === 'month' && startDay !== 1 && (
              <span className="muted small">
                {' '}
                {day(period.start)} – {day(shiftDay(period.end, -1))}
              </span>
            )}
          </span>
          <button className="button icon" aria-label={view === 'year' ? 'Next year' : 'Next month'} onClick={() => yearShift(view === 'year' ? 12 : 1)}>
            ›
          </button>
        </div>
        <button className="button" aria-expanded={settings} onClick={() => setSettings(v => !v)}>
          Plan settings
        </button>
      </div>

      {settings && (
        <div className="plan-settings">
          <label className="inline">
            <input
              type="checkbox"
              checked={includePlanned}
              onChange={e => {
                setIncludePlanned(e.target.checked)
                localStorage.setItem(PLANNED_KEY, String(e.target.checked))
              }}
            />
            Include planned operations
          </label>
          <span className="muted small">
            On: planned operations add to category plans and the forecast. Off: plans are the amounts you set, and plans you edit are saved as fixed amounts.
          </span>
          <span className="small">
            The period starts on day {startDay} of the month. <Link to="/settings/general">Change in Settings</Link>
          </span>
        </div>
      )}

      {!plans || !plan || !cashflow || !data ? (
        <p className="muted">Loading…</p>
      ) : view === 'year' ? (
        <YearTable data={data} mode={mode} month={month} startDay={startDay} onMonth={setMonth} tags={tags} extra={t => showAll && fits(t)} code={code} includePlanned={includePlanned} />
      ) : (
        <>
          <div className="plan-summary">
            <Stat label="Plan" units={total.plan} code={code} />
            <Stat label={mode === 'outcome' ? 'Spent' : 'Received'} units={total.actual} code={code} />
            <Stat label={total.plan - total.actual < 0 ? 'Over plan' : 'Left'} units={total.plan - total.actual} code={code} bad={total.plan - total.actual < 0} />
            <Stat label="Still planned" units={total.planned} code={code} />
          </div>
          <Outlook plans={plans} cashflow={cashflow} period={period} today={today} code={code} />
          <Cashflow data={data} cashflow={cashflow} today={today} code={code} />

          <ul className="plan-list">
            {mode === 'income' && (
              <li className="plan-row opening">
                <span className="plan-title">Balance at the start of the period</span>
                <span className="plan-amounts">{formatMoney(cashflow.opening, code)}</span>
              </li>
            )}
            {lines.map(l => (
              <PlanRow key={l.key} line={l} code={code} onOpen={() => setOpen(l.key)} {...edit} />
            ))}
            {transferLines.map(l => (
              <PlanRow key={l.key} line={l} code={code} onOpen={() => setOpen(l.key)} {...edit} />
            ))}
            {lines.length === 0 && transferLines.length === 0 && <li className="muted plan-empty">Nothing planned or spent in this period.</li>}
          </ul>
        </>
      )}
      <button className="button link plans-all" onClick={() => setShowAll(v => !v)}>
        {showAll ? 'Hide categories without plan' : 'Show all categories'}
      </button>

      {view === 'month' && selected && <PlanDrawer line={selected} {...edit} code={code} onClose={() => setOpen(null)} transactions={transactions} markers={markers} />}
    </section>
  )
}

function shiftDay(date: string, n: number) {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

function Stat({ label, units, code, bad, note }: { label: string; units: Units; code: string | undefined; bad?: boolean; note?: string }) {
  return (
    <div className="stat">
      <span className={`stat-value${bad ? ' bad' : ''}`}>{formatMoney(units, code)}</span>
      <span className="muted small">
        {label}
        {note && <> · {note}</>}
      </span>
    </div>
  )
}

/** Safe to spend (what is left of the expense plan, per day left) and the money free at the end of the period. */
function Outlook({ plans, cashflow, period, today, code }: { plans: Record<PlanMode, MonthPlan>; cashflow: PeriodCashflow; period: Period; today: string; code: string | undefined }) {
  const { income, outcome } = plans
  const { opening } = cashflow
  const daysLeft = today >= period.end ? 0 : daysBetween(today > period.start ? today : period.start, period.end)
  // opening + actual income − actual expenses (= the in-balance accounts' net change) + what is still to come
  // (MonthPlan.ahead, nothing once the period is over)
  const actual = cashflow.days.reduce((s, d) => s + d.actual, 0)
  const free = opening + actual + (daysLeft ? income.ahead - outcome.ahead : 0)
  return (
    <div className="plan-summary outlook">
      <Stat label="Safe to spend" units={daysLeft ? outcome.left : 0} code={code} note={daysLeft ? `${formatMoney(Math.floor(outcome.left / daysLeft), code)} a day for ${daysLeft} days` : 'period is over'} />
      <Stat label="Free at the end of the period" units={free} code={code} bad={free < 0} note={`balance at the start ${formatMoney(opening, code)}`} />
    </div>
  )
}

/** Balance by day: completed operations up to today, then still-planned ones. Clicking a day lists its operations. */
function Cashflow({ data, cashflow, today, code }: { data: PlanData; cashflow: PeriodCashflow; today: string; code: string | undefined }) {
  const accounts = useCollection('account')
  const [picked, setPicked] = useState<number | undefined>()
  let actual = cashflow.opening
  let planned = cashflow.opening
  const points = cashflow.days.map(d => {
    actual += d.actual
    planned += d.actual + d.planned
    return { date: d.date, actual, planned, past: d.date <= today }
  })
  // shortcut: Columns draws negatives as 0; a negative balance shows as an empty day (its tooltip has the amount)
  const series = [
    { key: 'actual', label: 'Balance', color: 'var(--series-1)', values: points.map(p => (p.past ? p.actual : 0)) },
    { key: 'planned', label: 'Planned balance', color: 'var(--series-other)', values: points.map(p => (p.past ? 0 : p.planned)) },
  ]
  const titles = points.map(p => `${day(p.date)}: ${p.past ? `balance ${formatMoney(p.actual, code)}` : `planned balance ${formatMoney(p.planned, code)}`}`)
  const date = picked === undefined ? undefined : points[picked]?.date
  const inBalance = (id: string | null) => id !== null && accounts.get(id)?.inBalance === true
  const touches = (op: Transaction | ReminderMarker) => inBalance(op.incomeAccount) || inBalance(op.outcomeAccount)
  const done = date ? [...data.transactions].filter(t => !t.deleted && t.date === date && touches(t)) : []
  const plannedOps = date ? [...data.markers].filter(m => m.state === 'planned' && m.date === date && touches(m)) : []
  return (
    <div className="plan-cashflow">
      <h2>Cashflow</h2>
      <Columns
        series={series}
        labels={points.map(p => p.date.slice(8).replace(/^0/, ''))}
        titles={titles}
        label="Balance by day"
        {...(picked === undefined ? {} : { active: picked })}
        onSelect={i => setPicked(i === picked ? undefined : i)}
        height={140}
        compact
      />
      <p className="muted small">
        <span className="swatch" style={{ background: 'var(--series-1)' }} /> balance <span className="swatch" style={{ background: 'var(--series-other)' }} /> with planned operations
        {date ? '' : ' · select a day to see its operations'}
      </p>
      {date && (
        <>
          <h3>{day(date)}</h3>
          {done.length + plannedOps.length === 0 ? (
            <p className="muted small">No operations on this day.</p>
          ) : (
            <ul className="drawer-ops">
              {plannedOps.map(m => (
                <li key={m.id} className="planned">
                  <OpCells op={m} showTag />
                </li>
              ))}
              {done.map(t => (
                <li key={t.id}>
                  <OpCells op={t} showTag />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  )
}

function OpCells({ op, showTag }: { op: Transaction | ReminderMarker; showTag: boolean }) {
  const accounts = useCollection('account')
  const tags = useCollection('tag')
  const instruments = useCollection('instrument')
  const shown = shownAmount(op, transactionKind(op, accounts), accounts)
  const tag = op.tag?.[0] ? tags.get(op.tag[0])?.title : undefined
  return (
    <>
      <span className="muted">{day(op.date)}</span>
      <span className="op-what">{[showTag ? tag : null, op.payee, op.comment].filter(Boolean).join(' · ') || '—'}</span>
      <span className="num">{formatMoney(shown.units, instruments.get(String(shown.instrument))?.shortTitle)}</span>
    </>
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
  mode: PlanMode
  period: Period
  includePlanned: boolean
}

function PlanRow({ line, code, onOpen, ...edit }: EditProps & { line: Line; code: string | undefined; onOpen: () => void }) {
  const c = line.cell
  const left = c.plan - c.actual
  const noPlan = c.plan === 0 && !line.own.locked
  return (
    <li className={`plan-row${line.child ? ' child' : ''}`}>
      <button className="plan-title" onClick={onOpen}>
        {line.title}
      </button>
      <span className="plan-amounts">
        <span className={left < 0 && !noPlan ? 'bad' : ''}>{formatMoney(c.actual, code)}</span>
        <span className="muted">{noPlan ? ' · ' : ' of '}</span>
        {line.tag !== undefined ? <PlanInput {...edit} line={line} code={code} /> : <span className={noPlan ? 'muted' : ''}>{noPlan ? 'no plan' : formatMoney(c.plan, code)}</span>}
      </span>
      {!noPlan && <Progress cell={c} />}
      <span className="plan-meta small">
        {!noPlan ? <span className={left < 0 ? 'bad' : 'muted'}>{left < 0 ? `${formatMoney(-left, code)} over` : `${formatMoney(left, code)} left`}</span> : <span />}
        {c.planned > 0 && <span className="muted">{formatMoney(c.planned, code)} still planned</span>}
      </span>
    </li>
  )
}

/** Writes the line's plan for the period; resolves to an error message or null. A parent's plan is the group's. */
function useSavePlan() {
  const store = useStore()
  const budgets = useCollection('budget')
  const user = useList('user')[0]
  return async (line: Line, { mode, period, includePlanned }: EditProps, plan: Units | null): Promise<string | null> => {
    if (!user || line.tag === undefined) return null
    if (plan === null ? !line.own.budget && !line.own.locked : plan === line.cell.plan) return null
    const existing = budgets.get(`${line.tag ?? 'null'}#${budgetDate(period)}`)
    const row = buildBudget(existing, { user: user.id, tag: line.tag, period, mode, plan, markers: line.cell.markers, exact: !includePlanned, now: Math.floor(Date.now() / 1000) })
    try {
      await store.save({ budget: [row] })
      return null
    } catch (e) {
      return errorText(e)
    }
  }
}

/** The plan amount; click to edit. Enter saves, Escape cancels, an empty field clears the budget. */
function PlanInput({ line, code, ...edit }: EditProps & { line: Line; code: string | undefined }) {
  const savePlan = useSavePlan()
  const [text, setText] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => input.current?.select(), [text === null])

  async function save() {
    if (text === null) return
    const raw = text.trim()
    const typed = raw === '' ? null : parseAmount(raw)
    if (raw !== '' && typed === null) return setError('Not a number')
    setText(null)
    setError(await savePlan(line, edit, typed))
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
  code,
  onClose,
  transactions,
  markers,
  ...edit
}: EditProps & { line: Line; code: string | undefined; onClose: () => void; transactions: readonly Transaction[]; markers: readonly ReminderMarker[] }) {
  const { mode, period } = edit
  const store = useStore()
  const accounts = useCollection('account')
  const dialog = useRef<HTMLDialogElement>(null)
  const [panel, setPanel] = useState<PanelTarget | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => dialog.current?.showModal(), [])

  const transfer = typeof line.members === 'string'
  const belongs = (op: Transaction | ReminderMarker) => {
    const where = planLine(op, accounts, mode)
    return typeof line.members === 'string' ? where === line.members : where === 'tag' && line.members.includes(op.tag?.[0] ?? null)
  }
  const inPeriod = (d: string) => d >= period.start && d < period.end
  const done = transactions.filter(t => !t.deleted && inPeriod(t.date) && belongs(t)).sort((a, b) => (a.date < b.date ? 1 : -1))
  const planned = markers.filter(m => m.state === 'planned' && inPeriod(m.date) && belongs(m)).sort((a, b) => (a.date < b.date ? -1 : 1))
  const c = line.cell
  const left = c.plan - c.actual
  const hasKids = !transfer && line.members.length > 1
  const showTag = hasKids || transfer

  async function skip(m: ReminderMarker) {
    if (!confirm(`Skip the plan of ${day(m.date)}? It stays in ZenMoney as deleted and no longer counts.`)) return
    setError(null)
    try {
      // verified: ZenMoney keeps state 'deleted' on write (test account); the reminder's other markers are untouched
      await store.save({ reminderMarker: [{ ...m, state: 'deleted' }] })
    } catch (e) {
      setError(errorText(e))
    }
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
              {line.tag !== undefined ? <PlanInput line={line} {...edit} code={code} /> : <span className="stat-value">{formatMoney(c.plan, code)}</span>}
              <span className="muted small">{transfer ? 'Plan (confirmed plans)' : `Plan until ${day(shiftDay(period.end, -1))}`}</span>
            </div>
            <Stat label={mode === 'outcome' ? 'Spent' : 'Received'} units={c.actual} code={code} />
            <Stat label={left < 0 ? 'Over plan' : 'Left'} units={left} code={code} bad={left < 0} />
          </div>
          {hasKids && (
            <p className="muted small">
              {line.own.budget || line.own.locked
                ? 'The plan covers the whole category with its subcategories.'
                : 'The plan is the sum of the subcategories’ plans until you set one for the whole category.'}
            </p>
          )}
          {line.own.locked && <p className="muted small">Fixed plan: planned operations do not add to it.</p>}
          {error && (
            <p className="bad small" role="alert">
              {error}
            </p>
          )}

          <h3>Planned operations</h3>
          {planned.length === 0 ? (
            <p className="muted small">No planned operations left in this period.</p>
          ) : (
            <ul className="drawer-ops">
              {planned.map(m => (
                <li key={m.id} className="planned">
                  <OpCells op={m} showTag={showTag} />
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

          <h3>Completed operations</h3>
          {done.length === 0 ? (
            <p className="muted small">No operations in this period.</p>
          ) : (
            <ul className="drawer-ops">
              {done.map(t => (
                <li key={t.id}>
                  <button className="op-open" onClick={() => setPanel({ mode: 'edit', transaction: t })}>
                    <OpCells op={t} showTag={showTag} />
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

/** Categories × 12 months of the year: inline plan edit, copy last month, quick fill for the selected month. */
function YearTable({
  data,
  mode,
  month,
  startDay,
  onMonth,
  tags,
  extra,
  code,
  includePlanned,
}: {
  data: PlanData
  mode: PlanMode
  month: string
  startDay: number
  onMonth: (month: string) => void
  tags: ReadonlyMap<string, Tag>
  extra: (t: Tag) => boolean
  code: string | undefined
  includePlanned: boolean
}) {
  const store = useStore()
  const user = useList('user')[0]
  const savePlan = useSavePlan()
  const [note, setNote] = useState<string | null>(null)
  const year = Number(month.slice(0, 4))
  // the year and the 12 months before it: presets look back up to 12 months from any month of the year
  const periods = useMemo(() => Array.from({ length: 24 }, (_, i) => monthPeriod(`${year - 1 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`, startDay)), [year, startDay])
  const plans = useMemo(() => periods.map(p => monthPlan(data, p, mode)), [periods, data, mode])
  const yearPlans = plans.slice(12)
  const defs = lineDefs(tags, yearPlans, extra)
  const sel = 12 + Number(month.slice(5)) - 1
  const edit = (i: number): EditProps => ({ mode, period: periods[i]!, includePlanned })

  async function copyPrevious() {
    if (!user) return
    const rows = copyBudgets(data.budgets, periods[sel - 1]!, periods[sel]!, mode, { user: user.id, now: Math.floor(Date.now() / 1000) })
    if (rows.length === 0) return setNote('Nothing to copy: the plans already match the previous month.')
    if (!confirm(`Copy ${rows.length} plan(s) of ${monthFormat.format(new Date(`${budgetDate(periods[sel - 1]!)}T00:00:00Z`))}? Plans set in both months are overwritten.`)) return
    try {
      await store.save({ budget: rows })
      setNote(`Copied ${rows.length} plan(s).`)
    } catch (e) {
      setNote(errorText(e))
    }
  }

  async function fill(def: LineDef, preset: FillPreset) {
    const line = withCells(def, plans[sel]!)
    const history = plans.slice(sel - 12, sel).map(p => withCells(def, p).cell.actual)
    setNote(await savePlan(line, edit(sel), presetPlan(preset, history, line.cell)))
  }

  return (
    <div className="plan-year">
      <div className="plan-year-tools">
        <span className="small">
          Selected: <strong>{monthFormat.format(new Date(`${budgetDate(periods[sel]!)}T00:00:00Z`))}</strong>
        </span>
        <button className="button" onClick={copyPrevious}>
          Copy previous month into this month
        </button>
        {note && (
          <span className="small muted" role="status">
            {note}
          </span>
        )}
      </div>
      <div className="plan-year-scroll">
        <table className="plan-year-table">
          <thead>
            <tr>
              <th>Category</th>
              {periods.slice(12).map((p, i) => (
                <th key={p.month} className={12 + i === sel ? 'sel' : undefined}>
                  <button className="button link" aria-pressed={12 + i === sel} onClick={() => onMonth(p.month)}>
                    {shortMonth.format(new Date(`${budgetDate(p)}T00:00:00Z`))}
                  </button>
                </th>
              ))}
              <th>Fill {shortMonth.format(new Date(`${budgetDate(periods[sel]!)}T00:00:00Z`))}</th>
            </tr>
          </thead>
          <tbody>
            {defs.map(def => (
              <tr key={def.key} className={def.child ? 'child' : undefined}>
                <th scope="row">{def.title}</th>
                {yearPlans.map((p, i) => {
                  const line = withCells(def, p)
                  return (
                    <td key={i} className={12 + i === sel ? 'sel' : undefined}>
                      <PlanInput line={line} {...edit(12 + i)} code={code} />
                      <span className={`small ${line.cell.plan && line.cell.actual > line.cell.plan ? 'bad' : 'muted'}`}>{line.cell.actual ? formatMoney(line.cell.actual, code) : ''}</span>
                    </td>
                  )
                })}
                <td>
                  <select
                    aria-label={`Fill the plan of ${def.title}`}
                    value=""
                    onChange={e => {
                      if (e.target.value) void fill(def, e.target.value as FillPreset)
                    }}
                  >
                    <option value="">Fill…</option>
                    {PRESETS.map(p => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </td>
              </tr>
            ))}
            {defs.length === 0 && (
              <tr>
                <td colSpan={14} className="muted plan-empty">
                  No plans or operations this year.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="muted small">Each cell: plan (click to edit) and the actual below. Fill uses actuals of earlier months.</p>
    </div>
  )
}
