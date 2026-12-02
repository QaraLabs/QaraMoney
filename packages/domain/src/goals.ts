// Goals: ZenMoney's sync API has no goal entity, so our goals live in one service reminder (see service.ts) with a JSON
// comment, on a dedicated archived, out-of-balance, zero-balance account. The reminder is one-off on a fixed past date
// and is never turned into markers. Amounts in the JSON are integer units (money.ts) of the user's currency.
import type { Account, AccountId, InstrumentId, IsoDate, Reminder, Tag, TagId, Transaction, UnixSeconds, UserId } from '@qaramoney/zenmoney-api'
import { buildAccount, NO_TERMS_FORM } from './dashboard.ts'
import { convertUnits, type Units } from './money.ts'
import { addInterval } from './period.ts'
import { isServiceReminder } from './service.ts'
import { accountBalance, type MonthTotals } from './transactions.ts'

export const GOALS_TYPE = 'qaramoney.goals'
export const DATA_ACCOUNT_TITLE = 'QaraMoney data'
/** startDate = endDate of the goals reminder: a fixed past day, so no client plans anything from it. */
export const GOALS_DATE = '2020-01-01'

/** Save `target` on `accountIds`; progress = their balance now minus `start` (their balance when the goal was made). */
export interface SavingsGoal {
  kind: 'savings'
  id: string
  title: string
  target: Units
  deadline: IsoDate | null
  accountIds: AccountId[]
  start: Units
}

/** Spend at most `monthlyTarget` a month on the category `tagId` (with its subcategories). */
export interface CategoryGoal {
  kind: 'category'
  id: string
  title: string
  tagId: TagId
  monthlyTarget: Units
}

export type Goal = SavingsGoal | CategoryGoal

export interface GoalsData {
  goals: Goal[]
  settings: { payYourselfFirstPercent: number }
}

export const EMPTY_GOALS: GoalsData = { goals: [], settings: { payYourselfFirstPercent: 0 } }

const isInt = (v: unknown): v is number => Number.isSafeInteger(v)
const isStr = (v: unknown): v is string => typeof v === 'string'

function validGoal(g: unknown): g is Goal {
  if (typeof g !== 'object' || g === null) return false
  const x = g as Record<string, unknown>
  if (!isStr(x.id) || !isStr(x.title)) return false
  if (x.kind === 'savings') return isInt(x.target) && isInt(x.start) && (x.deadline === null || isStr(x.deadline)) && Array.isArray(x.accountIds) && x.accountIds.every(isStr)
  return x.kind === 'category' && isStr(x.tagId) && isInt(x.monthlyTarget)
}

/** Our goals from a reminder comment; null when it is not ours. Malformed goals are dropped (others may edit the data). */
export function parseGoals(comment: string | null | undefined): GoalsData | null {
  let raw: unknown
  try {
    raw = JSON.parse(comment ?? '')
  } catch {
    return null
  }
  if (typeof raw !== 'object' || raw === null || (raw as { type?: unknown }).type !== GOALS_TYPE) return null
  const { goals, settings } = raw as { goals?: unknown; settings?: { payYourselfFirstPercent?: unknown } }
  const pct = settings?.payYourselfFirstPercent
  return { goals: Array.isArray(goals) ? goals.filter(validGoal) : [], settings: { payYourselfFirstPercent: isInt(pct) && pct >= 0 && pct <= 100 ? pct : 0 } }
}

export const goalsComment = (data: GoalsData): string => JSON.stringify({ type: GOALS_TYPE, version: 1, goals: data.goals, settings: data.settings })

export interface GoalsStore {
  reminder: Reminder | undefined
  account: Account | undefined
  data: GoalsData
}

/** Our goals reminder (the latest if two devices made one), its account, and the goals. Other service reminders are ignored. */
export function findGoals(reminders: Iterable<Reminder>, accounts: ReadonlyMap<string, Account>): GoalsStore {
  let reminder: Reminder | undefined
  let data: GoalsData | null = null
  for (const r of reminders) {
    if (!isServiceReminder(r) || (reminder && r.changed <= reminder.changed)) continue
    const d = parseGoals(r.comment)
    if (d) [reminder, data] = [r, d]
  }
  const account = reminder ? accounts.get(reminder.incomeAccount) : [...accounts.values()].find(a => a.title === DATA_ACCOUNT_TITLE && a.archive && !a.inBalance)
  return { reminder, account, data: data ?? EMPTY_GOALS }
}

/** Rows for `store.save`: the goals reminder rewritten, or created with the data account on first use. */
export function goalsWrite(
  data: GoalsData,
  current: Pick<GoalsStore, 'reminder' | 'account'>,
  ctx: { user: UserId; currency: InstrumentId; now: UnixSeconds; newId?: () => string },
): { account?: Account[]; reminder: Reminder[] } {
  const comment = goalsComment(data)
  if (current.reminder) return { reminder: [{ ...current.reminder, comment, changed: ctx.now }] }
  const newId = ctx.newId ?? (() => crypto.randomUUID())
  const account =
    current.account ??
    buildAccount(
      { title: DATA_ACCOUNT_TITLE, type: 'cash', instrument: ctx.currency, startBalance: '', creditLimit: '', inBalance: false, savings: false, archive: true, ...NO_TERMS_FORM },
      { user: ctx.user, now: ctx.now, newId },
    )
  const reminder: Reminder = {
    id: newId(),
    user: ctx.user,
    changed: ctx.now,
    incomeInstrument: account.instrument,
    incomeAccount: account.id,
    income: 1,
    outcomeInstrument: account.instrument,
    outcomeAccount: account.id,
    outcome: 0,
    tag: null,
    merchant: null,
    payee: null,
    comment,
    interval: null,
    step: 0,
    points: [0],
    startDate: GOALS_DATE,
    endDate: GOALS_DATE,
    notify: false,
  }
  return current.account ? { reminder: [reminder] } : { account: [account], reminder: [reminder] }
}

/** Σ balances of `ids` in `currency` (current rates); with `before`, as at the start of that day. Unknown ids are skipped. */
export function accountsBalance(
  ids: readonly AccountId[],
  input: { accounts: ReadonlyMap<string, Account>; transactions: readonly Transaction[]; instruments: ReadonlyMap<InstrumentId, { rate: number }>; currency: InstrumentId },
  before?: IsoDate,
): Units {
  const rate = (id: InstrumentId) => input.instruments.get(id)?.rate ?? 1
  const txs = before ? input.transactions.filter(t => t.date < before) : input.transactions
  let sum = 0
  for (const id of ids) {
    const a = input.accounts.get(id)
    if (a) sum += convertUnits(accountBalance(a, txs), rate(a.instrument), rate(input.currency))
  }
  return sum
}

/** Whole months from `from` to `to`, a started month counting as one; at least 1. */
export function monthsUntil(from: IsoDate, to: IsoDate): number {
  const [y1, m1, d1] = from.split('-').map(Number) as [number, number, number]
  const [y2, m2, d2] = to.split('-').map(Number) as [number, number, number]
  return Math.max(1, (y2 - y1) * 12 + (m2 - m1) + (d2 > d1 ? 1 : 0))
}

export interface SavingsStatus {
  saved: Units
  left: Units
  /** 0..100 */
  percent: number
  /** To save each month to meet the deadline; null without one or when done. */
  perMonth: Units | null
  /** When the target is reached at the pace of the last 3 months; null when done or not saving. */
  eta: IsoDate | null
}

/** `balance` = the goal accounts now, `balance3m` = three months ago (accountsBalance with `before`). */
export function savingsStatus(goal: SavingsGoal, balance: Units, balance3m: Units, today: IsoDate): SavingsStatus {
  const saved = balance - goal.start
  const left = Math.max(goal.target - saved, 0)
  const percent = goal.target > 0 ? Math.min(100, Math.max(0, Math.floor((saved * 100) / goal.target))) : 100
  const perMonth = left > 0 && goal.deadline ? Math.ceil(left / (goal.deadline > today ? monthsUntil(today, goal.deadline) : 1)) : null
  const pace = Math.floor((balance - balance3m) / 3)
  const eta = left > 0 && pace > 0 ? addInterval(today, 'month', Math.ceil(left / pace)) : null
  return { saved, left, percent, perMonth, eta }
}

/** The category's expenses with its subcategories, from monthTotals().byTag. */
export function categorySpent(tagId: TagId, byTag: MonthTotals['byTag'], tags: ReadonlyMap<string, Pick<Tag, 'parent'>>): Units {
  let sum = 0
  for (const [tag, flow] of byTag) if (tag !== null && (tag === tagId || tags.get(tag)?.parent === tagId)) sum += flow.outcome
  return sum
}

/** "Pay yourself first": set aside `percent` of income; the month's actual savings = income − expenses. */
export function payYourselfFirst(income: Units, outcome: Units, percent: number): { target: Units; saved: Units; rate: number | null } {
  const saved = income - outcome
  return { target: Math.round((income * percent) / 100), saved, rate: income > 0 ? Math.round((saved * 100) / income) : null }
}

/**
 * 50/30/20: needs = required expenses (`tag.required` true or null, and no category), wants = the rest of the
 * expenses, savings = income − expenses. Percent of income each; null without income.
 */
export function needsWantsSavings(totals: Pick<MonthTotals, 'income' | 'outcome' | 'byTag'>, tags: ReadonlyMap<string, Pick<Tag, 'required'>>) {
  let wants = 0
  for (const [tag, flow] of totals.byTag) if (tag !== null && tags.get(tag)?.required === false) wants += flow.outcome
  const parts = { needs: totals.outcome - wants, wants, savings: totals.income - totals.outcome }
  const pct = (v: Units) => (totals.income > 0 ? Math.round((v * 100) / totals.income) : null)
  return { ...parts, percent: { needs: pct(parts.needs), wants: pct(parts.wants), savings: pct(parts.savings) } }
}
