import type { Account, Instrument, InstrumentId, TagId, Transaction } from '@qaramoney/zenmoney-api'
import { convertUnits, toUnits, type Units } from './money.ts'
import type { Period } from './period.ts'

export type TransactionKind = 'expense' | 'income' | 'transfer' | 'debt'
type AccountTypes = ReadonlyMap<string, Pick<Account, 'type'>>

/**
 * By shape: one account = income or expense;
 * two accounts = transfer, or debt when one side is the `debt` account.
 */
export function transactionKind(t: Pick<Transaction, 'incomeAccount' | 'outcomeAccount' | 'income' | 'outcome'>, accounts: AccountTypes): TransactionKind {
  if (t.incomeAccount === t.outcomeAccount) return t.income > t.outcome ? 'income' : 'expense'
  const isDebt = (id: string | null) => id !== null && accounts.get(id)?.type === 'debt'
  return isDebt(t.incomeAccount) || isDebt(t.outcomeAccount) ? 'debt' : 'transfer'
}

/**
 * Verified rule: balance = startBalance + Σ income − Σ outcome of live transactions touching the account.
 * For loan and deposit `startBalance` is metadata (principal), so it is not added.
 */
export function accountBalance(account: Pick<Account, 'id' | 'type' | 'startBalance'>, transactions: Iterable<Transaction>): Units {
  let sum = account.type === 'loan' || account.type === 'deposit' ? 0 : toUnits(account.startBalance)
  for (const t of transactions) {
    if (t.deleted) continue
    if (t.incomeAccount === account.id) sum += toUnits(t.income)
    if (t.outcomeAccount === account.id) sum -= toUnits(t.outcome)
  }
  return sum
}

export interface Flow {
  income: Units
  outcome: Units
}

export interface MonthTotals extends Flow {
  /** Keyed by the main (first) tag; null = uncategorised. */
  byTag: Map<TagId | null, Flow>
}

export interface TotalsInput {
  transactions: Iterable<Transaction>
  accounts: AccountTypes
  instruments: ReadonlyMap<InstrumentId, Pick<Instrument, 'rate'>>
  /** Target instrument, normally `user.currency`. */
  currency: InstrumentId
}

/**
 * Income and expenses in the period, in `currency`, per main tag. Transfers and debts are not income or expense.
 * Every account counts (also those with inBalance false). Conversion uses current rates (see convertUnits).
 */
export function monthTotals({ transactions, accounts, instruments, currency }: TotalsInput, period: Pick<Period, 'start' | 'end'>): MonthTotals {
  const rate = (id: InstrumentId) => {
    const r = instruments.get(id)?.rate
    if (r === undefined) throw new Error(`unknown instrument ${id}`)
    return r
  }
  const target = rate(currency)
  const totals: MonthTotals = { income: 0, outcome: 0, byTag: new Map() }
  for (const t of transactions) {
    if (t.deleted || t.date < period.start || t.date >= period.end) continue
    const kind = transactionKind(t, accounts)
    if (kind !== 'income' && kind !== 'expense') continue
    const tag = t.tag?.[0] ?? null
    const flow = totals.byTag.get(tag) ?? { income: 0, outcome: 0 }
    if (kind === 'income') {
      const v = convertUnits(toUnits(t.income), rate(t.incomeInstrument), target)
      flow.income += v
      totals.income += v
    } else {
      const v = convertUnits(toUnits(t.outcome), rate(t.outcomeInstrument), target)
      flow.outcome += v
      totals.outcome += v
    }
    totals.byTag.set(tag, flow)
  }
  return totals
}
