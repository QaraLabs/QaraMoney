// Operations screen logic: amount parsing, display amounts, search, day groups, and the operation form <-> ZenMoney
// objects. Write shapes verified on a test account.
import type { Account, AccountId, DiffPayload, InstrumentId, IsoDate, Merchant, Reminder, ReminderMarker, TagId, Transaction, UnixSeconds, UserId } from '@qaramoney/zenmoney-api'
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
    viewed: true, // saving an edit counts as seeing it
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
  /** Weekly only: days of the week, 0 = Monday. Empty or missing = the start date's weekday. */
  weekdays?: number[]
}

/** 0 = Monday ... 6 = Sunday. */
export const weekday = (date: IsoDate) => (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7

/** Weekly on other weekdays than the start's: ZenMoney keeps it as `day` with step 7*N and the weekdays as points from a Monday. */
function weekdayPoints(start: IsoDate, { interval, weekdays }: Repeat): number[] | null {
  const days = [...new Set(weekdays ?? [])].sort()
  return interval === 'week' && days.length && !(days.length === 1 && days[0] === weekday(start)) ? days : null
}

/** Marker dates from the start up to the end date or one year ahead, at most 400. */
export function repeatDates(start: IsoDate, repeat: Repeat): IsoDate[] {
  const { interval, endDate } = repeat
  const step = Math.max(1, repeat.step)
  const horizon = addInterval(start, 'year', 1)
  const last = endDate && endDate < horizon ? endDate : horizon
  const points = weekdayPoints(start, repeat)
  const monday = addInterval(start, 'day', -weekday(start))
  const dates: IsoDate[] = []
  for (let k = 0; dates.length < 400; k++) {
    const next = points ? points.map(p => addInterval(monday, 'day', k * 7 * step + p)).filter(d => d >= start) : [addInterval(start, interval, k * step)]
    if (next.length && next[0]! > last) break
    dates.push(...next.filter(d => d <= last))
  }
  return dates.slice(0, 400)
}

/** The fields a reminder and its markers repeat, taken from a transaction or another marker. */
export function planLegs(t: Pick<Transaction, 'income' | 'outcome' | 'incomeInstrument' | 'outcomeInstrument' | 'tag' | 'merchant' | 'payee' | 'comment'> & { incomeAccount: AccountId | null; outcomeAccount: AccountId | null }) {
  return {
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
}

/**
 * A repeating operation: the reminder, its markers (planned; the one on the transaction's date `processed` and
 * linked to the transaction) and the transaction itself. Payload shape verified on the test account.
 */
export function buildRepeat(t: Transaction, repeat: Repeat, newId: () => string = () => crypto.randomUUID()): { reminder: Reminder; reminderMarker: ReminderMarker[]; transaction: Transaction } {
  const legs = planLegs(t)
  const points = weekdayPoints(t.date, repeat)
  const reminder: Reminder = {
    id: newId(),
    user: t.user,
    changed: t.changed,
    ...legs,
    interval: points ? 'day' : repeat.interval,
    step: Math.max(1, repeat.step) * (points ? 7 : 1),
    points: points ?? [0],
    startDate: points ? addInterval(t.date, 'day', -weekday(t.date)) : t.date,
    endDate: repeat.endDate,
    notify: false,
  }
  const reminderMarker = repeatDates(t.date, repeat).map(
    (date): ReminderMarker => ({ id: newId(), user: t.user, changed: t.changed, ...legs, date, reminder: reminder.id, state: date === t.date ? 'processed' : 'planned', notify: false, isForecast: false }),
  )
  const linked = reminderMarker.find(m => m.state === 'processed')
  return { reminder, reminderMarker, transaction: { ...t, reminderMarker: linked?.id ?? t.reminderMarker } }
}

/**
 * Deletes a whole repeating plan. Verified on the test account: deleting the reminder purges all its markers
 * (processed too) and clears `reminderMarker` on their facts, but an incremental pull does not report that, so the
 * markers are sent as deletions as well and the facts are unlinked explicitly. Marker writes in the same push are
 * dropped. Every id becomes a tombstone (never reused). `stamp` is set by the store.
 */
export function planDeletion(reminder: string, markers: Iterable<ReminderMarker>, transactions: Iterable<Transaction>, user: UserId): DiffPayload {
  const ids = new Set([...markers].filter(m => m.reminder === reminder).map(m => m.id))
  const unlinked = [...transactions].filter(t => t.reminderMarker && ids.has(t.reminderMarker)).map(t => ({ ...t, reminderMarker: null }))
  return {
    ...(unlinked.length ? { transaction: unlinked } : {}),
    deletion: [{ id: reminder, object: 'reminder', user, stamp: 0 }, ...[...ids].map(id => ({ id, object: 'reminderMarker', user, stamp: 0 }))],
  }
}

// ---- bulk edits ----

export type CategoryMode = 'add' | 'replace'

/** Replace: the category becomes the only tag. Add: appended as an extra tag (the main one when there was none). */
export function withCategory(t: Transaction, tag: TagId, mode: CategoryMode): Transaction {
  return { ...t, tag: mode === 'replace' ? [tag] : [...new Set([...(t.tag ?? []), tag])] }
}

/**
 * Two duplicates become one: the older row is kept with its empty fields filled from the other, which is deleted.
 * A plan link moves to the kept row.
 */
export function mergeDuplicates(a: Transaction, b: Transaction): [kept: Transaction, removed: Transaction] {
  const legs = (t: Transaction) => [t.incomeAccount, t.outcomeAccount, Number(t.income), Number(t.outcome)].join('|')
  if (legs(a) !== legs(b)) throw new Error('Only duplicates can be merged: same accounts and amounts.')
  const [keep, drop] = a.created <= b.created ? [a, b] : [b, a]
  return [
    {
      ...keep,
      tag: keep.tag?.length ? keep.tag : drop.tag,
      merchant: keep.merchant ?? drop.merchant,
      payee: keep.payee ?? drop.payee,
      comment: keep.comment ?? drop.comment,
      qrCode: keep.qrCode ?? drop.qrCode,
      reminderMarker: keep.reminderMarker ?? drop.reminderMarker,
    },
    { ...drop, deleted: true, reminderMarker: null },
  ]
}

/**
 * An expense on one account and an income on another (both sides of one move) become a transfer: the expense row
 * keeps its id and takes the income side; the income row is deleted. Throws a user-facing Error otherwise.
 */
export function combineToTransfer(a: Transaction, b: Transaction, accounts: Accounts): [transfer: Transaction, removed: Transaction] {
  const ka = transactionKind(a, accounts)
  const kb = transactionKind(b, accounts)
  const out = ka === 'expense' && kb === 'income' ? a : ka === 'income' && kb === 'expense' ? b : null
  if (!out) throw new Error('Select one expense and one income.')
  const inc = out === a ? b : a
  if (out.outcomeAccount === inc.incomeAccount) throw new Error('The expense and the income are on the same account.')
  return [
    {
      ...out,
      incomeAccount: inc.incomeAccount,
      income: inc.income,
      incomeInstrument: inc.incomeInstrument,
      incomeBankID: inc.incomeBankID,
      opIncome: null,
      opIncomeInstrument: null,
      opOutcome: null,
      opOutcomeInstrument: null,
      tag: null,
      comment: out.comment ?? inc.comment,
      // a plan link of the deleted income row moves over, so its marker never points at a deleted row
      reminderMarker: out.reminderMarker ?? inc.reminderMarker,
    },
    { ...inc, deleted: true, reminderMarker: null },
  ]
}

/** Live facts a planned marker could be linked to: same kind and account, not linked yet, within `days`, nearest first. */
export function linkCandidates(marker: ReminderMarker, transactions: Iterable<Transaction>, accounts: Accounts, days = 15): Transaction[] {
  const kind = transactionKind(marker, accounts)
  const from = addInterval(marker.date, 'day', -days)
  const to = addInterval(marker.date, 'day', days)
  const gap = (d: IsoDate) => Math.abs(Date.parse(d) - Date.parse(marker.date))
  return [...transactions]
    .filter(
      t =>
        !t.deleted &&
        !t.reminderMarker &&
        t.date >= from &&
        t.date <= to &&
        transactionKind(t, accounts) === kind &&
        (t.outcomeAccount === marker.outcomeAccount || t.incomeAccount === marker.incomeAccount),
    )
    .sort((x, y) => gap(x.date) - gap(y.date))
}

export interface SummaryLine {
  key: string
  count: number
  total: Units
  /** Rounded half away from zero to whole units. */
  average: Units
}

/** Count, total and average per key, largest absolute total first. */
export function summarize(rows: Iterable<{ key: string; units: Units }>): SummaryLine[] {
  const by = new Map<string, { count: number; total: Units }>()
  for (const r of rows) {
    const s = by.get(r.key) ?? { count: 0, total: 0 }
    s.count++
    s.total += r.units
    by.set(r.key, s)
  }
  return [...by].map(([key, s]) => ({ key, ...s, average: Math.sign(s.total) * Math.round(Math.abs(s.total) / s.count) })).sort((a, b) => Math.abs(b.total) - Math.abs(a.total))
}
