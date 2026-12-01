// Accounts (home) screen maths: account groups and totals, month tiles, category breakdown, stale accounts,
// and the account form <-> ZenMoney `account` object. Amounts are integer units (money.ts).
import type { Account, AccountType, InstrumentId, IsoDate, Tag, TagId, Transaction, UnixSeconds, UserId } from '@qaramoney/zenmoney-api'
import { convertUnits, fromUnits, toUnits, type Units } from './money.ts'
import { parseAmount } from './operations.ts'
import { addInterval, type Period } from './period.ts'
import { accountBalance, monthTotals, type MonthTotals, type TotalsInput } from './transactions.ts'

type Rates = ReadonlyMap<InstrumentId, { rate: number }>

const rateOf = (instruments: Rates, id: InstrumentId) => {
  const r = instruments.get(id)?.rate
  if (r === undefined) throw new Error(`unknown instrument ${id}`)
  return r
}

export type AccountGroup = 'accounts' | 'savings' | 'debts' | 'loans'
export const GROUP_ORDER: AccountGroup[] = ['accounts', 'savings', 'debts', 'loans']

/** debt account -> debts; savings flag -> savings; loan/deposit -> loans; everything else -> cards and accounts. */
export function accountGroup(a: Pick<Account, 'type' | 'savings'>): AccountGroup {
  if (a.type === 'debt') return 'debts'
  if (a.savings) return 'savings'
  if (a.type === 'loan' || a.type === 'deposit') return 'loans'
  return 'accounts'
}

export interface AccountRow {
  account: Account
  /** Balance in the account's own currency (computed by the verified balance rule). */
  units: Units
  /** The same in the target currency. */
  converted: Units
}

export interface AccountsSummary {
  groups: { group: AccountGroup; rows: AccountRow[]; /** in target currency, all rows shown */ total: Units }[]
  /** In target currency: non-archived accounts with `inBalance`. */
  total: Units
}

/** Groups in GROUP_ORDER (empty ones dropped), rows by title. Archived accounts only with `archived`. */
export function summarizeAccounts(
  { accounts, transactions, instruments, currency }: { accounts: Iterable<Account>; transactions: readonly Transaction[]; instruments: Rates; currency: InstrumentId },
  { archived = false } = {},
): AccountsSummary {
  const target = rateOf(instruments, currency)
  const byGroup = new Map<AccountGroup, AccountRow[]>()
  let total = 0
  for (const account of accounts) {
    if (account.archive && !archived) continue
    const units = accountBalance(account, transactions)
    const converted = convertUnits(units, rateOf(instruments, account.instrument), target)
    if (account.inBalance && !account.archive) total += converted
    const g = accountGroup(account)
    byGroup.set(g, [...(byGroup.get(g) ?? []), { account, units, converted }])
  }
  const groups = GROUP_ORDER.flatMap(group => {
    const rows = byGroup.get(group)
    if (!rows) return []
    rows.sort((a, b) => Number(a.account.archive) - Number(b.account.archive) || a.account.title.localeCompare(b.account.title))
    return [{ group, rows, total: rows.reduce((s, r) => s + r.converted, 0) }]
  })
  return { groups, total }
}

/**
 * Net debt per counterparty (`payee`), in the target currency: positive = owed to me, negative = I owe.
 * Lent: money -> debt account; borrowed or repaid: debt account -> money. Zero balances are dropped.
 */
export function debtsByPayee(transactions: Iterable<Transaction>, accounts: ReadonlyMap<string, Pick<Account, 'type'>>, instruments: Rates, currency: InstrumentId): { payee: string; units: Units }[] {
  const target = rateOf(instruments, currency)
  const isDebt = (id: string | null) => id !== null && accounts.get(id)?.type === 'debt'
  const sums = new Map<string, Units>()
  for (const t of transactions) {
    if (t.deleted || t.incomeAccount === t.outcomeAccount) continue
    const payee = t.payee?.trim() || '?'
    if (isDebt(t.incomeAccount)) sums.set(payee, (sums.get(payee) ?? 0) + convertUnits(toUnits(t.income), rateOf(instruments, t.incomeInstrument), target))
    else if (isDebt(t.outcomeAccount)) sums.set(payee, (sums.get(payee) ?? 0) - convertUnits(toUnits(t.outcome), rateOf(instruments, t.outcomeInstrument), target))
  }
  return [...sums].filter(([, u]) => u !== 0).map(([payee, units]) => ({ payee, units })).sort((a, b) => Math.abs(b.units) - Math.abs(a.units))
}

export interface MonthStats extends MonthTotals {
  /** Calendar days of the period, in order. */
  days: IsoDate[]
  dailyIncome: Units[]
  dailyOutcome: Units[]
}

/** monthTotals plus per-day income and expenses (same rules: transfers and debts excluded, current rates). */
export function monthStats(input: TotalsInput, period: Pick<Period, 'start' | 'end'>): MonthStats {
  const inPeriod = [...input.transactions].filter(t => t.date >= period.start && t.date < period.end)
  const totals = monthTotals({ ...input, transactions: inPeriod }, period)
  const days: IsoDate[] = []
  for (let d = period.start; d < period.end; d = addInterval(d, 'day', 1)) days.push(d)
  const byDay = new Map<IsoDate, Transaction[]>()
  for (const t of inPeriod) byDay.set(t.date, [...(byDay.get(t.date) ?? []), t])
  const daily = days.map(d => monthTotals({ ...input, transactions: byDay.get(d) ?? [] }, { start: d, end: addInterval(d, 'day', 1) }))
  return { ...totals, days, dailyIncome: daily.map(x => x.income), dailyOutcome: daily.map(x => x.outcome) }
}

/**
 * The previous period to compare with. For a running period (today inside it) only as many days of the
 * previous one as have elapsed, so a half month is not compared with a whole one.
 */
export function comparablePrevious(period: Pick<Period, 'start' | 'end'>, previous: Pick<Period, 'start' | 'end'>, today: IsoDate): Pick<Period, 'start' | 'end'> {
  if (today < period.start || today >= period.end) return previous
  let elapsed = 0
  for (let d = period.start; d <= today; d = addInterval(d, 'day', 1)) elapsed++
  const end = addInterval(previous.start, 'day', elapsed)
  return { start: previous.start, end: end < previous.end ? end : previous.end }
}

/** Whole-percent change; null when there is nothing to compare with. */
export const percentChange = (current: Units, previous: Units): number | null => (previous === 0 ? null : Math.round(((current - previous) / Math.abs(previous)) * 100))

export type SpendingVerdict = 'good' | 'medium' | 'high'

/** Expenses as a share of income: <= 70 % good, <= 100 % medium, above high (also when there is no income). */
export function spendingRatio(income: Units, outcome: Units): { percent: number | null; verdict: SpendingVerdict } {
  if (income === 0) return { percent: null, verdict: outcome > 0 ? 'high' : 'good' }
  const percent = Math.round((outcome / income) * 100)
  return { percent, verdict: percent <= 70 ? 'good' : percent <= 100 ? 'medium' : 'high' }
}

/** Running sums: [1, 2, 3] -> [1, 3, 6]. */
export const cumulative = (values: readonly Units[]): Units[] => {
  let s = 0
  return values.map(v => (s += v))
}

export interface CategorySlice {
  /** null = no category. For a parent's own spending next to its children, the parent id again. */
  id: TagId | null
  title: string
  units: Units
  children: CategorySlice[]
}

/** Expenses by parent category with subcategories, biggest first. A parent's direct spending is its own child slice. */
export function categoryBreakdown(byTag: MonthTotals['byTag'], tags: ReadonlyMap<string, Pick<Tag, 'id' | 'title' | 'parent'>>): CategorySlice[] {
  const parents = new Map<string, CategorySlice>()
  for (const [id, flow] of byTag) {
    if (flow.outcome === 0) continue
    const tag = id ? tags.get(id) : undefined
    const parent = tag?.parent ? tags.get(tag.parent) : undefined
    const root = parent ?? tag
    const key = root?.id ?? ''
    let slice = parents.get(key)
    if (!slice) parents.set(key, (slice = { id: root?.id ?? null, title: root?.title ?? 'No category', units: 0, children: [] }))
    slice.units += flow.outcome
    slice.children.push({ id: tag?.id ?? null, title: tag?.title ?? 'No category', units: flow.outcome, children: [] })
  }
  const bySize = (a: CategorySlice, b: CategorySlice) => b.units - a.units
  const out = [...parents.values()].sort(bySize)
  for (const p of out) p.children.sort(bySize)
  return out
}

/**
 * Accounts in use (not archived, not the debt account) whose last operation is at least `days` days before `today`,
 * stalest first; `last` null = never used.
 */
export function staleAccounts(accounts: Iterable<Account>, transactions: Iterable<Transaction>, today: IsoDate, days: number): { account: Account; last: IsoDate | null }[] {
  const last = new Map<string, IsoDate>()
  for (const t of transactions) {
    if (t.deleted) continue
    for (const id of [t.incomeAccount, t.outcomeAccount]) if (id && t.date > (last.get(id) ?? '')) last.set(id, t.date)
  }
  const limit = addInterval(today, 'day', -days)
  return [...accounts]
    .filter(a => !a.archive && a.type !== 'debt')
    .map(account => ({ account, last: last.get(account.id) ?? null }))
    .filter(r => r.last === null || r.last <= limit)
    .sort((a, b) => (a.last ?? '').localeCompare(b.last ?? ''))
}

/** Whole days between two calendar dates. */
export const daysBetween = (from: IsoDate, to: IsoDate): number => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000)

// Account form. Every type but the single debt account can be created and edited, loans and deposits with their
// terms (ZenMoney accepted type, currency, start balance and term changes on the test account).
export const ACCOUNT_TYPES: AccountType[] = ['cash', 'ccard', 'checking', 'emoney', 'deposit', 'loan']
export const hasTerms = (type: AccountType) => type === 'loan' || type === 'deposit'
export type TermInterval = 'day' | 'month' | 'year'

export interface AccountForm {
  title: string
  type: AccountType
  instrument: InstrumentId
  /** Typed amount, may be negative. For a loan or deposit the principal. */
  startBalance: string
  creditLimit: string
  inBalance: boolean
  savings: boolean
  archive: boolean
  // loan / deposit terms
  /** Yearly interest in percent. */
  percent: string
  /** Deposit: interest is capitalised. Loan: annuity payments. */
  capitalization: boolean
  startDate: IsoDate | ''
  endDateOffset: string
  endDateOffsetInterval: TermInterval
  /** '' = paid at the end of the term. */
  payoffInterval: 'month' | 'year' | ''
  payoffStep: string
}

/** Defaults of the term fields for accounts that have none. */
export const NO_TERMS_FORM = { percent: '', capitalization: true, startDate: '', endDateOffset: '12', endDateOffsetInterval: 'month', payoffInterval: 'month', payoffStep: '1' } as const

export const accountFormFrom = (a: Account): AccountForm => ({
  title: a.title,
  type: a.type,
  instrument: a.instrument,
  startBalance: String(a.startBalance),
  creditLimit: a.creditLimit ? String(a.creditLimit) : '',
  inBalance: a.inBalance,
  savings: Boolean(a.savings),
  archive: a.archive,
  ...NO_TERMS_FORM,
  ...(hasTerms(a.type) && {
    percent: a.percent === null ? '' : String(a.percent),
    capitalization: a.capitalization ?? true,
    startDate: a.startDate ?? '',
    endDateOffset: a.endDateOffset ? String(a.endDateOffset) : '12',
    endDateOffsetInterval: (['day', 'year'].includes(a.endDateOffsetInterval ?? '') ? a.endDateOffsetInterval : 'month') as TermInterval,
    payoffInterval: (['month', 'year'].includes(a.payoffInterval ?? '') ? a.payoffInterval : '') as AccountForm['payoffInterval'],
    payoffStep: a.payoffStep ? String(a.payoffStep) : '1',
  }),
})

function signedAmount(input: string, field: string): Units {
  if (input.trim() === '') return 0
  const units = parseAmount(input)
  if (units === null) throw new Error(`${field}: not a number`)
  return input.trim().startsWith('-') ? -units : units
}

const NO_TERMS = { capitalization: null, percent: null, startDate: null, endDateOffset: null, endDateOffsetInterval: null, payoffStep: null, payoffInterval: null }

function terms(form: AccountForm): Pick<Account, keyof typeof NO_TERMS> {
  const percent = Number(form.percent.trim().replace(',', '.'))
  if (form.percent.trim() === '' || !(percent >= 0 && percent < 100)) throw new Error('Interest: a percent from 0 to 99.99')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.startDate)) throw new Error('Enter the start date')
  const whole = (s: string, field: string) => {
    const n = Number(s)
    if (!Number.isInteger(n) || n < 1) throw new Error(`${field}: a whole number from 1`)
    return n
  }
  const payoff = form.payoffInterval || null
  return {
    capitalization: form.capitalization,
    percent,
    startDate: form.startDate,
    endDateOffset: whole(form.endDateOffset, 'Term'),
    endDateOffsetInterval: form.endDateOffsetInterval,
    // ZenMoney stores step 0 when paid at the end
    payoffStep: payoff ? whole(form.payoffStep, 'Payment every') : 0,
    payoffInterval: payoff,
  }
}

/**
 * Whole `account` object for a diff write. Editing keeps every field of `base` (unknown ones too) and changes only
 * the form's; the debt account changes only title and flags. New accounts follow the shape ZenMoney returns:
 * loan/deposit fields null for other types, `balanceCorrectionType: 'request'`.
 */
export function buildAccount(form: AccountForm, ctx: { user: UserId; now: UnixSeconds; base?: Account; newId?: () => string }): Account {
  const title = form.title.trim()
  if (!title) throw new Error('Enter a title')
  const flags = { title, inBalance: form.inBalance, savings: form.savings, archive: form.archive, changed: ctx.now }
  if (ctx.base?.type === 'debt') return { ...ctx.base, ...flags }
  if (!ACCOUNT_TYPES.includes(form.type)) throw new Error(`Accounts of type ${form.type} cannot be created here`)
  const creditLimit = signedAmount(form.creditLimit, 'Credit limit')
  if (creditLimit < 0) throw new Error('Credit limit cannot be negative')
  const startBalance = fromUnits(signedAmount(form.startBalance, hasTerms(form.type) ? 'Amount' : 'Start balance'))
  const base = ctx.base
  // the balance formula differs (term accounts leave startBalance out), so a switch would silently move the balance
  if (base && hasTerms(base.type) !== hasTerms(form.type)) throw new Error('A loan or deposit cannot become another account type, or the reverse')
  // untouched terms keep ZenMoney's values: the form cannot show every interval (e.g. week)
  const termKeys = Object.keys(NO_TERMS) as (keyof typeof NO_TERMS)[]
  const before = base && accountFormFrom(base)
  const termsEdited = !before || (Object.keys(NO_TERMS_FORM) as (keyof typeof NO_TERMS_FORM)[]).some(k => form[k] !== before[k])
  const termFields = !hasTerms(form.type) ? NO_TERMS : base && !termsEdited ? (Object.fromEntries(termKeys.map(k => [k, base[k]])) as Pick<Account, keyof typeof NO_TERMS>) : terms(form)
  const typed = { type: form.type, instrument: form.instrument, startBalance, creditLimit: fromUnits(creditLimit), ...termFields }
  if (base) return { ...base, ...typed, ...flags }
  return {
    id: (ctx.newId ?? (() => crypto.randomUUID()))(),
    user: ctx.user,
    role: null,
    company: null,
    syncID: null,
    // ignored on write, recomputed by the server; set so the optimistic copy shows the right number
    // (a loan or deposit starts at 0: its principal moves in by an ordinary transfer)
    balance: hasTerms(form.type) ? 0 : startBalance,
    enableCorrection: false,
    balanceCorrectionType: 'request',
    enableSMS: false,
    private: false,
    ...typed,
    ...flags,
  }
}
