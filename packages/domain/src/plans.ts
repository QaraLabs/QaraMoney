// Plans screen maths: per-category plan (budget) vs actual for one period, and the budget row an edit writes.
// Semantics verified on the test account:
// - lock false: plan = budget amount + Σ this month's markers of the tag that are not deleted (planned and processed);
// - lock true: plan = the budget amount exactly, markers ignored;
// - transfers have no stored budget: their plan is Σ processed transfer markers.
// Parent categories: the server never derives a parent row from its children (checked on the test account), and
// ZenMoney support says a parent's plan sums its subcategories until the parent's own plan is edited; from then on
// the parent's row is the plan of the whole group. So a parent row (amount ≠ 0 or locked) is the group plan and is
// NOT added to the children's plans; without one the group plan = parent's markers + Σ children's plans.
// Inferred, not verified: an unlocked parent row adds the markers of the whole group (as a leaf adds its own).
import type { Account, Budget, Instrument, InstrumentId, IsoDate, ReminderMarker, Tag, TagId, Transaction, UnixSeconds, UserId } from '@qaramoney/zenmoney-api'
import { GLOBAL_BUDGET_TAG } from '@qaramoney/zenmoney-api'
import { convertUnits, fromUnits, SCALE, toUnits, type Units } from './money.ts'
import { addInterval, type Period } from './period.ts'
import { transactionKind } from './transactions.ts'

export type PlanMode = 'income' | 'outcome'

export interface PlanCell {
  /** Stored budget amount (0 when there is no row). */
  budget: Units
  locked: boolean
  /** What the user sees as the plan. */
  plan: Units
  actual: Units
  /** Markers of the period still in `planned` state ("still planned"). */
  planned: Units
  /** Σ markers of the period that are not deleted (planned + processed). */
  markers: Units
}

/** Where transfers out of (into) the in-balance accounts go (come from), by the other account. */
export type TransferLine = 'savings' | 'credits' | 'debts'
export const TRANSFER_LINES: readonly TransferLine[] = ['savings', 'credits', 'debts']

export interface MonthPlan {
  /** Each tag's own cell, keyed by main tag; null = uncategorised. Only tags with a budget, a marker or an operation. */
  byTag: Map<TagId | null, PlanCell>
  /** Parent tags with at least one child in `byTag`: the whole group (see the header for the plan rule). */
  groups: Map<TagId, PlanCell>
  /** Transfers and debts that leave (outcome) or enter (income) the in-balance accounts. */
  transfers: Record<TransferLine, PlanCell>
  /** Top-level lines (groups, ungrouped tags, transfer lines) added up: no parent is counted twice. */
  total: PlanCell
  /** Σ over the top-level lines of what is left of their plan, max(plan − actual, 0). */
  left: Units
  /** Σ over the top-level lines of what is still to come, max(plan − actual, still planned, 0): the forecast. */
  ahead: Units
}

export interface PlanInput {
  transactions: Iterable<Transaction>
  markers: Iterable<ReminderMarker>
  budgets: Iterable<Budget>
  accounts: ReadonlyMap<string, Pick<Account, 'type' | 'inBalance'>>
  instruments: ReadonlyMap<InstrumentId, Pick<Instrument, 'rate'>>
  /** Budgets and the result are in this instrument, normally `user.currency`. */
  currency: InstrumentId
  /** Tag parents, for groups; without it every tag is its own line. */
  tags?: ReadonlyMap<TagId, Pick<Tag, 'parent'>>
  /** false: plans ignore markers (budget amounts only, transfers 0). Default true. */
  includePlanned?: boolean
}

const empty = (): PlanCell => ({ budget: 0, locked: false, plan: 0, actual: 0, planned: 0, markers: 0 })

/** Budget row date of a period: always the 1st of the labelled month. */
export const budgetDate = (period: Pick<Period, 'month'>) => `${period.month}-01`

type Op = Parameters<typeof transactionKind>[0]

/** Where an operation or marker counts on the plan of `mode`: its category, the transfers line, or nowhere. */
export function planLine(op: Op, accounts: PlanInput['accounts'], mode: PlanMode): 'tag' | TransferLine | null {
  const kind = transactionKind(op, accounts)
  if (kind === 'income' || kind === 'expense') return (kind === 'income') === (mode === 'income') ? 'tag' : null
  const inBalance = (id: string | null) => id !== null && accounts.get(id)?.inBalance === true
  const [from, to] = [inBalance(op.outcomeAccount), inBalance(op.incomeAccount)]
  if (!(mode === 'outcome' ? from && !to : !from && to)) return null
  const other = accounts.get((mode === 'outcome' ? op.incomeAccount : op.outcomeAccount) ?? '')?.type
  return other === 'debt' ? 'debts' : other === 'loan' || other === 'ccard' ? 'credits' : 'savings'
}

export function monthPlan(input: PlanInput, period: Period, mode: PlanMode): MonthPlan {
  const { accounts, instruments, includePlanned = true } = input
  const target = rate(instruments, input.currency)
  const amount = (op: Pick<Transaction, 'income' | 'outcome' | 'incomeInstrument' | 'outcomeInstrument'>) =>
    mode === 'income' ? convertUnits(toUnits(op.income), rate(instruments, op.incomeInstrument), target) : convertUnits(toUnits(op.outcome), rate(instruments, op.outcomeInstrument), target)
  const classify = (op: Op) => planLine(op, accounts, mode)

  const byTag = new Map<TagId | null, PlanCell>()
  const cell = (tag: TagId | null) => {
    let c = byTag.get(tag)
    if (!c) byTag.set(tag, (c = empty()))
    return c
  }
  const transfers: Record<TransferLine, PlanCell> = { savings: empty(), credits: empty(), debts: empty() }
  const line = (kind: 'tag' | TransferLine, op: Op & Pick<Transaction, 'tag'>) => (kind === 'tag' ? cell(op.tag?.[0] ?? null) : transfers[kind])
  const inPeriod = (date: string) => date >= period.start && date < period.end

  const date = budgetDate(period)
  for (const b of input.budgets) {
    if (b.date !== date || b.tag === GLOBAL_BUDGET_TAG) continue
    const value = toUnits(mode === 'income' ? b.income : b.outcome)
    const locked = mode === 'income' ? b.incomeLock : b.outcomeLock
    if (value === 0 && !locked) continue
    Object.assign(cell(b.tag), { budget: value, locked })
  }
  for (const m of input.markers) {
    if (m.state === 'deleted' || !inPeriod(m.date)) continue
    const kind = classify(m)
    if (!kind) continue
    const v = amount(m)
    const c = line(kind, m)
    c.markers += v
    if (m.state === 'planned') c.planned += v
    else if (kind !== 'tag' && includePlanned) c.plan += v // processed transfer
  }
  for (const t of input.transactions) {
    if (t.deleted || !inPeriod(t.date)) continue
    const kind = classify(t)
    if (kind) line(kind, t).actual += amount(t)
  }

  const added = (c: PlanCell) => (includePlanned ? c.markers : 0)
  const parentOf = (tag: TagId | null) => (tag === null ? null : (input.tags?.get(tag)?.parent ?? null))
  const groups = new Map<TagId, PlanCell>()
  const kidsPlan = new Map<TagId, Units>()
  for (const [tag, c] of byTag) {
    c.plan = c.locked ? c.budget : c.budget + added(c)
    const p = parentOf(tag)
    if (p === null) continue
    const g = groups.get(p) ?? { ...(byTag.get(p) ?? empty()), plan: 0 }
    groups.set(p, { ...g, actual: g.actual + c.actual, planned: g.planned + c.planned, markers: g.markers + c.markers })
    kidsPlan.set(p, (kidsPlan.get(p) ?? 0) + c.plan)
  }
  for (const [p, g] of groups) {
    const own = byTag.get(p) ?? empty()
    const hasRow = own.budget !== 0 || own.locked
    g.plan = !hasRow ? added(own) + (kidsPlan.get(p) ?? 0) : own.locked ? own.budget : own.budget + added(g)
  }

  const top = [...[...byTag].filter(([tag]) => parentOf(tag) === null && !groups.has(tag as TagId)).map(([, c]) => c), ...groups.values(), ...Object.values(transfers)]
  const total = empty()
  let left = 0
  let ahead = 0
  for (const c of top) {
    total.markers += c.markers
    total.plan += c.plan
    total.actual += c.actual
    total.planned += c.planned
    left += Math.max(c.plan - c.actual, 0)
    ahead += Math.max(c.plan - c.actual, c.planned, 0)
  }
  return { byTag, groups, transfers, total, left, ahead }
}

function rate(instruments: PlanInput['instruments'], id: InstrumentId): number {
  const r = instruments.get(id)?.rate
  if (r === undefined) throw new Error(`unknown instrument ${id}`)
  return r
}

export interface BudgetEdit {
  user: UserId
  tag: TagId | null
  period: Pick<Period, 'month'>
  mode: PlanMode
  /** The plan the user typed; null clears the budget. */
  plan: Units | null
  /** `PlanCell.markers` of the line (the whole group for a parent). */
  markers: Units
  /** Store the plan locked, exactly as typed (planned operations not included). */
  exact?: boolean
  now: UnixSeconds
}

/**
 * Whole budget row for `store.save`. A plan is stored unlocked as plan − markers so later markers still
 * add up; a plan below the markers is stored locked (exact). Clearing = amount 0, unlocked (Documented).
 * A positive plan equal to the markers is stored locked too: amount 0 unlocked would read as "no row" and turn a
 * parent's group plan back into the sum of its children.
 */
export function buildBudget(existing: Budget | undefined, e: BudgetEdit): Budget {
  const base: Budget = existing ?? {
    user: e.user,
    changed: e.now,
    date: budgetDate(e.period),
    tag: e.tag,
    income: 0,
    outcome: 0,
    incomeLock: false,
    outcomeLock: false,
    isIncomeForecast: false,
    isOutcomeForecast: false,
  }
  const locked = e.plan !== null && (e.exact === true || e.plan < e.markers || (e.plan === e.markers && e.plan > 0))
  const value = e.plan === null ? 0 : locked ? e.plan : e.plan - e.markers
  return e.mode === 'income'
    ? { ...base, income: fromUnits(value), incomeLock: locked, changed: e.now }
    : { ...base, outcome: fromUnits(value), outcomeLock: locked, changed: e.now }
}

/** The `mode` side of budget rows of month `from`, written onto month `to` (other side and other rows untouched). */
export function copyBudgets(budgets: Iterable<Budget>, from: Pick<Period, 'month'>, to: Pick<Period, 'month'>, mode: PlanMode, ctx: { user: UserId; now: UnixSeconds }): Budget[] {
  const [src, dst] = [budgetDate(from), budgetDate(to)]
  const rows = [...budgets]
  const out: Budget[] = []
  for (const b of rows) {
    if (b.date !== src || b.tag === GLOBAL_BUDGET_TAG) continue
    const [value, lock] = mode === 'income' ? [b.income, b.incomeLock] : [b.outcome, b.outcomeLock]
    const base = rows.find(r => r.date === dst && r.tag === b.tag) ?? { ...b, user: ctx.user, date: dst, income: 0, outcome: 0, incomeLock: false, outcomeLock: false }
    const [had, hadLock] = mode === 'income' ? [base.income, base.incomeLock] : [base.outcome, base.outcomeLock]
    if (had === value && hadLock === lock) continue
    out.push(mode === 'income' ? { ...base, income: value, incomeLock: lock, changed: ctx.now } : { ...base, outcome: value, outcomeLock: lock, changed: ctx.now })
  }
  return out
}

export type FillPreset = 'last' | 'avg3' | 'avg6' | 'avg12' | 'cover'

/**
 * Quick-fill plan: previous month's actual, the average actual of the last 3/6/12 months (rounded to whole
 * currency units), or "cover the overspend" = max(plan, actual). `history` = actuals of earlier months, oldest first.
 */
export function presetPlan(preset: FillPreset, history: readonly Units[], cell: Pick<PlanCell, 'plan' | 'actual'>): Units {
  if (preset === 'cover') return Math.max(cell.plan, cell.actual)
  if (preset === 'last') return history.at(-1) ?? 0
  const n = Number(preset.slice(3))
  const sum = history.slice(-n).reduce((s, v) => s + v, 0)
  return Math.round(sum / n / SCALE) * SCALE
}

export interface CashflowDay {
  date: IsoDate
  /** Net change of the in-balance accounts by completed operations. */
  actual: Units
  /** Net change by still-planned operations of the period (overdue ones are moved to today). */
  planned: Units
}

export interface PeriodCashflow {
  /** Σ balances of the non-archived in-balance accounts at the start of the period. */
  opening: Units
  days: CashflowDay[]
}

type CashAccount = Pick<Account, 'type' | 'inBalance' | 'archive' | 'startBalance' | 'instrument'>

/** Day-by-day money of the non-archived in-balance accounts in the period (target currency, current rates). */
export function periodCashflow(
  input: Pick<PlanInput, 'transactions' | 'markers' | 'instruments' | 'currency' | 'includePlanned'> & { accounts: ReadonlyMap<string, CashAccount> },
  period: Period,
  today: IsoDate,
): PeriodCashflow {
  const { accounts, instruments, includePlanned = true } = input
  const target = rate(instruments, input.currency)
  const counts = (a: CashAccount | undefined): a is CashAccount => a !== undefined && a.inBalance && !a.archive
  const side = (id: string | null) => counts(id === null ? undefined : accounts.get(id))
  const delta = (op: Pick<Transaction, 'incomeAccount' | 'outcomeAccount' | 'income' | 'outcome' | 'incomeInstrument' | 'outcomeInstrument'>) =>
    (side(op.incomeAccount) ? convertUnits(toUnits(op.income), rate(instruments, op.incomeInstrument), target) : 0) -
    (side(op.outcomeAccount) ? convertUnits(toUnits(op.outcome), rate(instruments, op.outcomeInstrument), target) : 0)

  let opening = 0
  // loan/deposit startBalance is metadata, as in accountBalance
  for (const a of accounts.values()) if (counts(a) && a.type !== 'loan' && a.type !== 'deposit') opening += convertUnits(toUnits(a.startBalance), rate(instruments, a.instrument), target)
  const days: CashflowDay[] = []
  const index = new Map<IsoDate, CashflowDay>()
  for (let d = period.start; d < period.end; d = addInterval(d, 'day', 1)) {
    const day = { date: d, actual: 0, planned: 0 }
    days.push(day)
    index.set(d, day)
  }
  for (const t of input.transactions) {
    if (t.deleted || t.date >= period.end) continue
    if (t.date < period.start) opening += delta(t)
    else index.get(t.date)!.actual += delta(t)
  }
  const first = today < period.start ? period.start : today
  if (includePlanned && first < period.end)
    for (const m of input.markers) if (m.state === 'planned' && m.date >= period.start && m.date < period.end) index.get(m.date < first ? first : m.date)!.planned += delta(m)
  return { opening, days }
}
