import assert from 'node:assert/strict'
import { test } from 'node:test'
import { diffFull as d, ids } from '@qaramoney/zenmoney-api/fixtures/diff-full'
import { accountBalance, convertUnits, formatMoney, fromUnits, monthPeriod, monthTotals, periodOf, shiftPeriod, sumUnits, toDecimalString, toUnits, transactionKind } from './index.ts'

const accounts = new Map(d.account.map(a => [a.id, a]))
const instruments = new Map(d.instrument.map(i => [i.id, i]))
const txn = (n: number) => d.transaction.find(t => t.id.endsWith(String(n).padStart(12, '0')))!

test('money parses exactly through the decimal string and sums as integers', () => {
  assert.equal(toUnits(12450.5), 124505000)
  assert.equal(toUnits(23456.78), 234567800)
  assert.equal(toUnits(0.0001), 1)
  assert.equal(toUnits(-350000), -3500000000)
  assert.equal(toUnits(1e-7), 0)
  assert.equal(sumUnits([toUnits(0.1), toUnits(0.2)]), toUnits(0.3)) // 0.1 + 0.2 !== 0.3 in floats
  assert.equal(fromUnits(toUnits(6041.67)), 6041.67)
  assert.equal(toDecimalString(-124505001), '-12450.5001')
  assert.equal(toDecimalString(0), '0')
  assert.equal(formatMoney(toUnits(1234.5), 'USD', 'en-US'), '$1,234.50')
  assert.equal(formatMoney(toUnits(-2), 'USDT', 'en-US'), '-2 USDT')
})

test('conversion goes through RUB rates and rounds once', () => {
  // 18.99 USD -> KZT: 18.99 * 80.5 / 0.1612
  assert.equal(convertUnits(toUnits(18.99), 80.5, 0.1612), 94832196)
  assert.equal(convertUnits(123, 1, 1), 123)
})

test('transaction kinds by shape', () => {
  assert.equal(transactionKind(txn(5), accounts), 'expense')
  assert.equal(transactionKind(txn(6), accounts), 'income')
  assert.equal(transactionKind(txn(8), accounts), 'transfer')
  assert.equal(transactionKind(txn(10), accounts), 'transfer')
  assert.equal(transactionKind(txn(12), accounts), 'debt')
  assert.equal(transactionKind(txn(19), accounts), 'debt')
})

test('computed balances match server balances for every fixture account', () => {
  for (const a of d.account) assert.equal(accountBalance(a, d.transaction), toUnits(a.balance), a.title)
})

test('periods respect monthStartDay', () => {
  assert.deepEqual(monthPeriod('2026-11'), { month: '2026-11', start: '2026-11-01', end: '2026-12-01' })
  assert.deepEqual(monthPeriod('2026-12', 25), { month: '2026-12', start: '2026-12-25', end: '2027-01-25' })
  assert.deepEqual(monthPeriod('2027-01', 31), { month: '2027-01', start: '2027-01-31', end: '2027-02-28' })
  assert.equal(periodOf('2026-11-24', 25).month, '2026-10')
  assert.equal(periodOf('2026-11-25', 25).month, '2026-11')
  assert.equal(periodOf('2026-01-03', 10).month, '2025-12')
  assert.equal(shiftPeriod(monthPeriod('2026-01'), -1).month, '2025-12')
})

test('month totals per main tag in the user currency, transfers and deleted rows excluded', () => {
  const user = d.user[0]!
  const totals = monthTotals({ transactions: d.transaction, accounts, instruments, currency: user.currency }, monthPeriod('2026-11', user.monthStartDay))
  assert.equal(totals.income, toUnits(650000) + toUnits(6114.25))
  // rent + groceries + taxi + 18.99 USD cloud (converted) + groceries/gifts + utilities; the deleted cafe row is out
  assert.equal(totals.outcome, toUnits(180000) + toUnits(9870) + toUnits(2350) + 94832196 + toUnits(4500) + toUnits(23456.78))
  assert.deepEqual(totals.byTag.get(ids.tag.groceries), { income: 0, outcome: toUnits(9870) + toUnits(4500) })
  assert.deepEqual(totals.byTag.get(ids.tag.utilities), { income: 0, outcome: 94832196 + toUnits(23456.78) })
  assert.equal(totals.byTag.get(ids.tag.cafe), undefined)
  assert.equal(totals.byTag.get(ids.tag.gifts), undefined)
})
