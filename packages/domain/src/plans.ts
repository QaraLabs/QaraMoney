// Plans screen maths: per-category plan (budget) vs actual for one period, and the budget row an edit writes.
// Semantics verified on the test account:
// - lock false: plan = budget amount + Σ this month's markers of the tag that are not deleted (planned and processed);
// - lock true: plan = the budget amount exactly, markers ignored;
// - transfers have no stored budget: their plan is Σ processed transfer markers.
import type { Account, Budget, Instrument, InstrumentId, ReminderMarker, TagId, Transaction, UnixSeconds, UserId } from '@qaramoney/zenmoney-api'
import { GLOBAL_BUDGET_TAG } from '@qaramoney/zenmoney-api'
import { convertUnits, fromUnits, toUnits, type Units } from './money.ts'
import type { Period } from './period.ts'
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

export interface MonthPlan {
  /** Keyed by main tag; null = uncategorised. Only tags with a budget, a marker or an operation. */
  byTag: Map<TagId | null, PlanCell>
  /** Transfers and debts that leave (outcome) or enter (income) the in-balance accounts. */
  transfers: PlanCell
  total: PlanCell
}

export interface PlanInput {
  transactions: Iterable<Transaction>
  markers: Iterable<ReminderMarker>
  budgets: Iterable<Budget>
  accounts: ReadonlyMap<string, Pick<Account, 'type' | 'inBalance'>>
  instruments: ReadonlyMap<InstrumentId, Pick<Instrument, 'rate'>>
  /** Budgets and the result are in this instrument, normally `user.currency`. */
  currency: InstrumentId
}

const empty = (): PlanCell => ({ budget: 0, locked: false, plan: 0, actual: 0, planned: 0, markers: 0 })

/** Budget row date of a period: always the 1st of the labelled month. */
export const budgetDate = (period: Pick<Period, 'month'>) => `${period.month}-01`

type Op = Parameters<typeof transactionKind>[0]

/** Where an operation or marker counts on the plan of `mode`: its category, the transfers line, or nowhere. */
export function planLine(op: Op, accounts: PlanInput['accounts'], mode: PlanMode): 'tag' | 'transfer' | null {
  const kind = transactionKind(op, accounts)
  if (kind === 'income' || kind === 'expense') return (kind === 'income') === (mode === 'income') ? 'tag' : null
  const inBalance = (id: string | null) => id !== null && accounts.get(id)?.inBalance === true
  const [from, to] = [inBalance(op.outcomeAccount), inBalance(op.incomeAccount)]
  return (mode === 'outcome' ? from && !to : !from && to) ? 'transfer' : null
}

export function monthPlan(input: PlanInput, period: Period, mode: PlanMode): MonthPlan {
  const { accounts, instruments } = input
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
  const transfers = empty()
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
    const c = kind === 'tag' ? cell(m.tag?.[0] ?? null) : transfers
    c.markers += v
    if (m.state === 'planned') c.planned += v
    else if (kind === 'transfer') c.plan += v // processed
  }
  for (const t of input.transactions) {
    if (t.deleted || !inPeriod(t.date)) continue
    const kind = classify(t)
    if (kind) (kind === 'tag' ? cell(t.tag?.[0] ?? null) : transfers).actual += amount(t)
  }

  const total = { ...transfers }
  for (const c of byTag.values()) {
    c.plan = c.locked ? c.budget : c.budget + c.markers
    total.markers += c.markers
    total.plan += c.plan
    total.actual += c.actual
    total.planned += c.planned
  }
  return { byTag, transfers, total }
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
  /** `PlanCell.markers` of the tag. */
  markers: Units
  now: UnixSeconds
}

/**
 * Whole budget row for `store.save`. A plan is stored unlocked as plan − markers so later markers still
 * add up; a plan below the markers is stored locked (exact). Clearing = amount 0, unlocked (Documented).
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
  const locked = e.plan !== null && e.plan < e.markers
  const value = e.plan === null ? 0 : locked ? e.plan : e.plan - e.markers
  return e.mode === 'income'
    ? { ...base, income: fromUnits(value), incomeLock: locked, changed: e.now }
    : { ...base, outcome: fromUnits(value), outcomeLock: locked, changed: e.now }
}
