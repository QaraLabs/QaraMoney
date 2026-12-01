// Account page maths: balance over time, balance correction, annuity loan schedule, runway. Amounts are integer units.
import type { Account, IsoDate, Transaction, UnixSeconds, UserId } from '@qaramoney/zenmoney-api'
import type { AccountsSummary } from './dashboard.ts'
import { toDecimalString, toUnits, type Units } from './money.ts'
import { buildTransaction } from './operations.ts'
import { addInterval, type Period } from './period.ts'
import { accountBalance } from './transactions.ts'

/** End-of-day balances for each day of [start, end), rebuilt backwards from the current balance. */
export function balanceHistory(account: Pick<Account, 'id' | 'type' | 'startBalance'>, transactions: readonly Transaction[], period: Pick<Period, 'start' | 'end'>): { days: IsoDate[]; balances: Units[] } {
  const delta = new Map<IsoDate, Units>()
  let running = accountBalance(account, transactions)
  for (const t of transactions) {
    if (t.deleted) continue
    const v = (t.incomeAccount === account.id ? toUnits(t.income) : 0) - (t.outcomeAccount === account.id ? toUnits(t.outcome) : 0)
    if (v === 0) continue
    // everything on or after `end` happened after the last shown day
    if (t.date >= period.end) running -= v
    else delta.set(t.date, (delta.get(t.date) ?? 0) + v)
  }
  const days: IsoDate[] = []
  for (let d = period.start; d < period.end; d = addInterval(d, 'day', 1)) days.push(d)
  const balances = new Array<Units>(days.length)
  for (let i = days.length - 1; i >= 0; i--) {
    balances[i] = running
    running -= delta.get(days[i]!) ?? 0
  }
  return { days, balances }
}

export const CORRECTION_COMMENT = 'Balance correction'

/**
 * The operation that moves the balance from `current` to `target`: income or expense on the account itself, no
 * category, a "Balance correction" comment. Null when there is nothing to correct.
 */
export function balanceCorrection(
  account: Pick<Account, 'id' | 'type' | 'instrument'>,
  current: Units,
  target: Units,
  ctx: { user: UserId; now: UnixSeconds; date: IsoDate; newId?: () => string },
): Transaction | null {
  const diff = target - current
  if (diff === 0) return null
  const form = { kind: diff > 0 ? 'income' : 'expense', amount: toDecimalString(Math.abs(diff)), toAmount: '', account: account.id, toAccount: null, debt: 'lent', tag: null, payee: '', date: ctx.date, comment: CORRECTION_COMMENT } as const
  return buildTransaction(form, { user: ctx.user, now: ctx.now, accounts: new Map([[account.id, account]]), merchants: [], ...(ctx.newId ? { newId: ctx.newId } : {}) })
}

export interface Payment {
  date: IsoDate
  payment: Units
  interest: Units
  principal: Units
  /** Owed after this payment. */
  remaining: Units
}

/** Equal payments of `principal` over `n` periods at `rate` per period; the last one clears the rounding rest. */
export function annuity(principal: Units, rate: number, n: number): Omit<Payment, 'date'>[] {
  if (n <= 0 || principal <= 0) return []
  const payment = rate === 0 ? Math.round(principal / n) : Math.round((principal * rate) / (1 - (1 + rate) ** -n))
  const out: Omit<Payment, 'date'>[] = []
  let remaining = principal
  for (let i = 0; i < n; i++) {
    const interest = Math.round(remaining * rate)
    const part = i === n - 1 ? remaining : Math.min(remaining, payment - interest)
    remaining -= part
    out.push({ payment: part + interest, interest, principal: part, remaining })
  }
  return out
}

type LoanTerms = Pick<Account, 'type' | 'percent' | 'startDate' | 'endDateOffset' | 'endDateOffsetInterval' | 'payoffInterval' | 'payoffStep'>

/** Last day of a loan or deposit term; null without terms. */
export function termEnd(a: LoanTerms): IsoDate | null {
  const unit = a.endDateOffsetInterval as 'day' | 'week' | 'month' | 'year' | null
  if (!a.startDate || !a.endDateOffset || !unit || !['day', 'week', 'month', 'year'].includes(unit)) return null
  return addInterval(a.startDate, unit, a.endDateOffset)
}

/**
 * Remaining annuity payments of a loan that owes `owed` (positive) today: on the start date's day every
 * `payoffStep` months, after `today`, up to the term end. Empty for anything else.
 */
export function loanSchedule(a: LoanTerms, owed: Units, today: IsoDate): Payment[] {
  const end = termEnd(a)
  // shortcut: monthly payoff only (what loans use); yearly or bullet repayment shows no schedule
  if (a.type !== 'loan' || !end || a.payoffInterval !== 'month' || owed <= 0) return []
  const step = a.payoffStep || 1
  const dates: IsoDate[] = []
  for (let k = 1; ; k++) {
    const d = addInterval(a.startDate!, 'month', k * step)
    if (d > end) break
    if (d > today) dates.push(d)
  }
  return annuity(owed, ((a.percent ?? 0) / 100 / 12) * step, dates.length).map((p, i) => ({ date: dates[i]!, ...p }))
}

/**
 * Liquid money (in-balance, not archived cards, accounts and savings, in the summary's currency) and how many
 * months it covers at the average of `monthlyExpenses`; months null without expenses.
 */
export function runway(summary: AccountsSummary, monthlyExpenses: readonly Units[]): { liquid: Units; months: number | null } {
  let liquid = 0
  for (const g of summary.groups) {
    if (g.group !== 'accounts' && g.group !== 'savings') continue
    for (const r of g.rows) if (r.account.inBalance && !r.account.archive) liquid += r.converted
  }
  const spent = monthlyExpenses.reduce((s, v) => s + v, 0)
  return { liquid, months: spent > 0 ? Math.round((liquid * monthlyExpenses.length * 10) / spent) / 10 : null }
}
