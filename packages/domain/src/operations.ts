// Operations screen logic: amount parsing, display amounts, search, day groups, and the operation form <-> ZenMoney
// objects. Write shapes verified on a test account.
import type { Account, AccountId, InstrumentId, IsoDate, Merchant, Reminder, ReminderMarker, TagId, Transaction, UnixSeconds, UserId } from '@qaramoney/zenmoney-api'
import { fromUnits, SCALE, toDecimalString, toUnits, type Units } from './money.ts'
import { addInterval } from './period.ts'
import { transactionKind, type TransactionKind } from './transactions.ts'

type Legs = Pick<Transaction, 'incomeAccount' | 'outcomeAccount' | 'income' | 'outcome' | 'incomeInstrument' | 'outcomeInstrument'> &
  Partial<Pick<Transaction, 'opIncome' | 'opOutcome' | 'opIncomeInstrument' | 'opOutcomeInstrument'>>
type AccountInfo = Pick<Account, 'id' | 'type' | 'instrument'>
type Accounts = ReadonlyMap<string, AccountInfo>

/**
 * User input to units: '1 234,56', '1234.56', '1,234.56', '1.234,56'. With both separators the last one is the
 * decimal point; a lone comma is a decimal comma. Null when it is not a number or has more than 4 decimals.
 */
export function parseAmount(input: string): Units | null {
  let s = input.replace(/[\s  '’]/g, '').replace(/^[+-]/, '')
  const dec = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','))
  // the same separator twice ('1,234,567') is grouping, not a decimal point
  if (dec >= 0 && s.indexOf(s[dec]!) !== dec) s = s.replaceAll(s[dec]!, '')
  else if (dec >= 0) s = s.slice(0, dec).replace(/[.,]/g, '') + '.' + s.slice(dec + 1)
  const m = /^(\d*)(?:\.(\d{0,4}))?$/.exec(s)
  if (!m || (!m[1] && !m[2])) return null
  return Number(m[1] || 0) * SCALE + Number((m[2] ?? '').padEnd(4, '0'))
}

export interface Shown {
  /** Signed: negative leaves the user's money, positive arrives, 0 = neutral (own transfer). */
  units: Units
  instrument: InstrumentId
  /** Second amount: a transfer's received side in another currency, or a payment's own currency. */
  also?: { units: Units; instrument: InstrumentId }
}

const isDebtAccount = (accounts: Accounts, id: string | null) => id !== null && accounts.get(id)?.type === 'debt'

/** How a row's amount is shown. Debts are signed from the user's side: lent = out, borrowed or repaid = in. */
export function shownAmount(t: Legs, kind: TransactionKind, accounts: Accounts): Shown {
  const out = toUnits(t.outcome)
  const inc = toUnits(t.income)
  switch (kind) {
    case 'expense': {
      const shown: Shown = { units: -out, instrument: t.outcomeInstrument }
      if (t.opOutcome && t.opOutcomeInstrument && t.opOutcomeInstrument !== t.outcomeInstrument) shown.also = { units: -toUnits(t.opOutcome), instrument: t.opOutcomeInstrument }
      return shown
    }
    case 'income': {
      const shown: Shown = { units: inc, instrument: t.incomeInstrument }
      if (t.opIncome && t.opIncomeInstrument && t.opIncomeInstrument !== t.incomeInstrument) shown.also = { units: toUnits(t.opIncome), instrument: t.opIncomeInstrument }
      return shown
    }
    case 'debt':
      return isDebtAccount(accounts, t.incomeAccount) ? { units: -out, instrument: t.outcomeInstrument } : { units: inc, instrument: t.incomeInstrument }
    case 'transfer':
      return t.incomeInstrument === t.outcomeInstrument && inc === out
        ? { units: out, instrument: t.outcomeInstrument }
        : { units: -out, instrument: t.outcomeInstrument, also: { units: inc, instrument: t.incomeInstrument } }
  }
}

/** Lowercase text a row is searched by: titles, payee, comment and its amounts as plain decimals. */
export function searchText(parts: (string | null | undefined)[], t: Pick<Transaction, 'income' | 'outcome'>): string {
  const amounts = [t.income, t.outcome].filter(a => a > 0).map(a => toDecimalString(toUnits(a)))
  return [...parts, ...amounts].filter(Boolean).join(' ').toLowerCase()
}

/** Every word of the query must occur. Numbers may be typed as '1 234,50'. */
export function matchesQuery(text: string, query: string): boolean {
  const q = query
    .toLowerCase()
    .replace(/(\d)[\s  ]+(?=\d{3}(?!\d))/g, '$1')
    .replace(/(\d),(\d)/g, '$1.$2')
  return q
    .split(/\s+/)
    .filter(Boolean)
    .map(w => (/^\d+\.\d*$/.test(w) ? w.replace(/\.?0+$/, '') : w))
    .every(w => text.includes(w))
}

export interface DayGroup<T> {
  date: IsoDate
  items: T[]
}

/** Consecutive rows with the same date; rows must already be sorted by date. */
export function groupByDay<T extends { date: IsoDate }>(rows: Iterable<T>): DayGroup<T>[] {
  const groups: DayGroup<T>[] = []
  for (const row of rows) {
    const last = groups[groups.length - 1]
    if (last?.date === row.date) last.items.push(row)
    else groups.push({ date: row.date, items: [row] })
  }
  return groups
}

// ---- operation form ----

export type DebtDirection = 'lent' | 'borrowed'

/** The create/edit panel's state. Amounts are the raw text the user typed. */
export interface OperationForm {
  kind: TransactionKind
  amount: string
  /** Transfer between currencies: the amount that arrives. */
  toAmount: string
  /** Expense/income account, transfer source, or the money side of a debt. */
  account: AccountId
  toAccount: AccountId | null
  /** lent / I returned a debt: money -> debt account. borrowed / was repaid: debt account -> money. */
  debt: DebtDirection
  tag: TagId | null
  /** Free text; matched to a merchant by title. */
  payee: string
  date: IsoDate
  comment: string
}

/** Form state of an existing transaction or a planned marker. */
export function formFrom(t: Legs & Pick<Transaction, 'tag' | 'payee' | 'comment' | 'date'>, accounts: Accounts, merchantTitle?: string): OperationForm {
  const kind = transactionKind(t, accounts)
  const lent = kind === 'debt' && isDebtAccount(accounts, t.incomeAccount)
  const dec = (a: number) => toDecimalString(toUnits(a))
  return {
    kind,
    amount: dec(kind === 'income' || (kind === 'debt' && !lent) ? t.income : t.outcome),
    toAmount: kind === 'transfer' ? dec(t.income) : '',
    account: ((kind === 'debt' && !lent) || kind === 'income' ? t.incomeAccount : t.outcomeAccount) ?? '',
    toAccount: kind === 'transfer' ? t.incomeAccount : null,
    debt: lent || kind !== 'debt' ? 'lent' : 'borrowed',
    tag: t.tag?.[0] ?? null,
    payee: t.payee ?? merchantTitle ?? '',
    date: t.date,
    comment: t.comment ?? '',
  }
}

export interface BuildContext {
  user: UserId
  now: UnixSeconds
  accounts: Accounts
  merchants: Iterable<Pick<Merchant, 'id' | 'title'>>
  /** The transaction being edited: unknown fields and extra tags survive. */
  base?: Transaction
  /** Planned marker this fact fulfils. */
  reminderMarker?: string
  newId?: () => string
}

/** Whole transaction object for `store.save`. Throws an Error with a user-facing message when the form is invalid. */
export function buildTransaction(form: OperationForm, ctx: BuildContext): Transaction {
  const amount = parseAmount(form.amount)
  if (!amount) throw new Error('Enter an amount greater than 0.')
  const account = ctx.accounts.get(form.account)
  if (!account) throw new Error('Choose an account.')
  const payee = form.payee.trim()

  let legs: Legs
  if (form.kind === 'expense' || form.kind === 'income') {
    const v = fromUnits(amount)
    legs = { incomeAccount: account.id, outcomeAccount: account.id, incomeInstrument: account.instrument, outcomeInstrument: account.instrument, income: form.kind === 'income' ? v : 0, outcome: form.kind === 'expense' ? v : 0 }
  } else if (form.kind === 'transfer') {
    const to = form.toAccount ? ctx.accounts.get(form.toAccount) : undefined
    if (!to || to.id === account.id) throw new Error('Choose two different accounts.')
    let received = amount
    if (to.instrument !== account.instrument) {
      received = parseAmount(form.toAmount) ?? 0
      if (!received) throw new Error('Enter the amount received in the other currency.')
    }
    legs = { outcomeAccount: account.id, outcomeInstrument: account.instrument, outcome: fromUnits(amount), incomeAccount: to.id, incomeInstrument: to.instrument, income: fromUnits(received) }
  } else {
    const debt = [...ctx.accounts.values()].find(a => a.type === 'debt')
    if (!debt) throw new Error('This ZenMoney account has no debt account.')
    if (!payee) throw new Error('Enter who the debt is with.')
    // both legs carry the money account's amount and currency (verified on the owner's data)
    const v = fromUnits(amount)
    const [from, to] = form.debt === 'lent' ? [account.id, debt.id] : [debt.id, account.id]
    legs = { outcomeAccount: from, incomeAccount: to, outcome: v, income: v, outcomeInstrument: account.instrument, incomeInstrument: account.instrument }
  }

  const merchant = payee ? [...ctx.merchants].find(m => m.title.toLowerCase() === payee.toLowerCase()) : undefined
  const base = ctx.base
  const sameMoney = base !== undefined && base.income === legs.income && base.outcome === legs.outcome && base.incomeAccount === legs.incomeAccount && base.outcomeAccount === legs.outcomeAccount
  // the first tag is the category; extra tags of an edited row are kept behind it
  const tags = form.kind === 'expense' || form.kind === 'income' ? [...new Set([form.tag, ...(base?.tag ?? [])])].filter(t => t !== null) : []
  return {
    // shape of a new transaction
    id: ctx.newId?.() ?? crypto.randomUUID(),
    user: ctx.user,
    created: ctx.now,
    deleted: false,
    viewed: true,
    hold: null,
    qrCode: null,
    source: null,
    originalPayee: null,
    incomeBankID: null,
    outcomeBankID: null,
    latitude: null,
    longitude: null,
    reminderMarker: null,
    ...base,
    ...legs,
    // a stale foreign-currency amount would contradict a changed amount
    opIncome: sameMoney ? (base.opIncome ?? null) : null,
    opOutcome: sameMoney ? (base.opOutcome ?? null) : null,
    opIncomeInstrument: sameMoney ? (base.opIncomeInstrument ?? null) : null,
    opOutcomeInstrument: sameMoney ? (base.opOutcomeInstrument ?? null) : null,
    tag: tags.length ? tags : null,
    merchant: merchant?.id ?? null,
    payee: merchant?.title ?? (payee || null),
    comment: form.comment.trim() || null,
    date: form.date,
    changed: ctx.now,
    ...(ctx.reminderMarker ? { reminderMarker: ctx.reminderMarker } : {}),
  }
}

// ---- repeat (reminder + markers) ----

export type RepeatInterval = 'day' | 'week' | 'month' | 'year'

export interface Repeat {
  interval: RepeatInterval
  /** Every `step` intervals. */
  step: number
  endDate: IsoDate | null
}

/** Marker dates from the start up to the end date or one year ahead, at most 400. */
export function repeatDates(start: IsoDate, { interval, step, endDate }: Repeat): IsoDate[] {
  const horizon = addInterval(start, 'year', 1)
  const last = endDate && endDate < horizon ? endDate : horizon
  const dates: IsoDate[] = []
  for (let k = 0; dates.length < 400; k++) {
    const d = addInterval(start, interval, k * Math.max(1, step))
    if (d > last) break
    dates.push(d)
  }
  return dates
}

/**
 * A repeating operation: the reminder, its markers (the first one `processed` and linked to the transaction,
 * the rest `planned`) and the transaction itself. Payload shape verified on the test account.
 */
export function buildRepeat(t: Transaction, repeat: Repeat, newId: () => string = () => crypto.randomUUID()): { reminder: Reminder; reminderMarker: ReminderMarker[]; transaction: Transaction } {
  const legs = {
    incomeAccount: t.incomeAccount ?? '',
    outcomeAccount: t.outcomeAccount ?? '',
    income: t.income,
    outcome: t.outcome,
    incomeInstrument: t.incomeInstrument,
    outcomeInstrument: t.outcomeInstrument,
    tag: t.tag,
    merchant: t.merchant,
    payee: t.payee,
    comment: t.comment,
  }
  const reminder: Reminder = {
    id: newId(),
    user: t.user,
    changed: t.changed,
    ...legs,
    interval: repeat.interval,
    step: Math.max(1, repeat.step),
    points: [0],
    startDate: t.date,
    endDate: repeat.endDate,
    notify: false,
  }
  const reminderMarker = repeatDates(t.date, repeat).map(
    (date, i): ReminderMarker => ({ id: newId(), user: t.user, changed: t.changed, ...legs, date, reminder: reminder.id, state: i === 0 ? 'processed' : 'planned', notify: false, isForecast: false }),
  )
  return { reminder, reminderMarker, transaction: { ...t, reminderMarker: reminderMarker[0]!.id } }
}
