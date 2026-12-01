import assert from 'node:assert/strict'
import { test } from 'node:test'
import { diffFull as d, ids } from '@qaramoney/zenmoney-api/fixtures/diff-full'
import {
  accountFormFrom,
  accountGroup,
  buildAccount,
  categoryBreakdown,
  comparablePrevious,
  convertUnits,
  cumulative,
  debtsByPayee,
  monthPeriod,
  monthStats,
  NO_TERMS_FORM,
  percentChange,
  spendingRatio,
  staleAccounts,
  summarizeAccounts,
  toUnits,
  type AccountForm,
} from './index.ts'

const accounts = new Map(d.account.map(a => [a.id, a]))
const instruments = new Map(d.instrument.map(i => [i.id, i]))
const tags = new Map(d.tag.map(t => [t.id, t]))
const KZT = 10543
const A = ids.account

test('accounts are grouped; the total counts only inBalance accounts in the user currency', () => {
  assert.deepEqual(d.account.map(accountGroup), ['accounts', 'accounts', 'accounts', 'savings', 'loans', 'debts'])
  const s = summarizeAccounts({ accounts: d.account, transactions: d.transaction, instruments, currency: KZT })
  const usd = convertUnits(toUnits(381.01), 80.5, 0.1612)
  assert.equal(s.total, toUnits(37300) + toUnits(806432.47) + usd)
  assert.deepEqual(s.groups.map(g => g.group), ['accounts', 'savings', 'debts', 'loans'])
  assert.deepEqual(s.groups[0]!.rows.map(r => r.account.title), ['Altyn USD', 'Steppe Card', 'Wallet'])
  assert.equal(s.groups[0]!.rows[0]!.units, toUnits(381.01))
  assert.equal(s.groups[3]!.total, toUnits(-350000))
  const archived = { ...accounts.get(A.wallet)!, archive: true }
  const hidden = summarizeAccounts({ accounts: [archived], transactions: d.transaction, instruments, currency: KZT })
  assert.deepEqual(hidden, { groups: [], total: 0 })
  const shown = summarizeAccounts({ accounts: [archived], transactions: d.transaction, instruments, currency: KZT }, { archived: true })
  assert.equal(shown.total, 0) // visible, but archived accounts stay out of the total
  assert.equal(shown.groups[0]!.total, toUnits(37300))
})

test('debts per counterparty: lent minus repaid', () => {
  assert.deepEqual(debtsByPayee(d.transaction, accounts, instruments, KZT), [{ payee: 'Alex', units: toUnits(5000) }])
})

test('month stats split totals by day', () => {
  const s = monthStats({ transactions: d.transaction, accounts, instruments, currency: KZT }, monthPeriod('2026-11'))
  assert.equal(s.days.length, 30)
  assert.equal(s.dailyOutcome.reduce((a, b) => a + b, 0), s.outcome)
  assert.equal(s.dailyIncome.reduce((a, b) => a + b, 0), s.income)
  assert.equal(s.dailyOutcome[4], toUnits(180000)) // rent on the 5th
  assert.equal(s.dailyIncome[9], toUnits(650000)) // salary on the 10th
  assert.deepEqual(cumulative([1, 2, 3]), [1, 3, 6])
})

test('a running month is compared with the same number of days of the previous one', () => {
  const nov = monthPeriod('2026-11')
  const oct = monthPeriod('2026-10')
  assert.deepEqual(comparablePrevious(nov, oct, '2026-11-10'), { start: '2026-10-01', end: '2026-10-11' })
  assert.deepEqual(comparablePrevious(nov, oct, '2026-12-03'), oct)
  assert.deepEqual(comparablePrevious(monthPeriod('2026-03'), monthPeriod('2026-02'), '2026-03-31'), { start: '2026-02-01', end: '2026-03-01' })
  assert.equal(percentChange(150, 100), 50)
  assert.equal(percentChange(50, -100), 150)
  assert.equal(percentChange(1, 0), null)
  assert.deepEqual(spendingRatio(1000, 650), { percent: 65, verdict: 'good' })
  assert.deepEqual(spendingRatio(1000, 1000), { percent: 100, verdict: 'medium' })
  assert.deepEqual(spendingRatio(0, 5), { percent: null, verdict: 'high' })
})

test('categories roll up into parents, biggest first', () => {
  const s = monthStats({ transactions: d.transaction, accounts, instruments, currency: KZT }, monthPeriod('2026-11'))
  const b = categoryBreakdown(s.byTag, tags)
  assert.deepEqual(b.map(p => p.title), ['Home', 'Food', 'Transport'])
  assert.equal(b[0]!.units, toUnits(180000) + 94832196 + toUnits(23456.78))
  assert.deepEqual(b[0]!.children.map(c => c.title), ['Rent', 'Utilities'])
  assert.equal(b.reduce((sum, p) => sum + p.units, 0), s.outcome)
  // a parent's own spending is a child slice with the parent id
  const direct = categoryBreakdown(new Map([[ids.tag.food, { income: 0, outcome: 5 }], [null, { income: 0, outcome: 7 }]]), tags)
  assert.deepEqual(direct.map(p => [p.id, p.title, p.children[0]!.id]), [[null, 'No category', null], [ids.tag.food, 'Food', ids.tag.food]])
})

test('stale accounts: no operation for N days, debt account and archived ignored', () => {
  assert.deepEqual(staleAccounts(d.account, d.transaction, '2026-11-30', 30), [])
  assert.deepEqual(staleAccounts(d.account, d.transaction, '2026-11-30', 20).map(r => [r.account.title, r.last]), [['Steppe Deposit', '2026-11-01']])
  const unused = { ...accounts.get(A.wallet)!, id: 'unused' }
  assert.equal(staleAccounts([unused], d.transaction, '2026-11-30', 30)[0]!.last, null)
})

test('account form builds whole objects', () => {
  const form: AccountForm = { title: ' Demo ', type: 'ccard', instrument: KZT, startBalance: '-1 234,5', creditLimit: '50000', inBalance: true, savings: false, archive: false, ...NO_TERMS_FORM }
  const created = buildAccount(form, { user: 100001, now: 1796040000, newId: () => 'new' })
  assert.equal(created.title, 'Demo')
  assert.equal(created.startBalance, -1234.5)
  assert.equal(created.creditLimit, 50000)
  assert.equal(created.balanceCorrectionType, 'request')
  assert.deepEqual(Object.keys(created).sort(), Object.keys(d.account[0]!).sort()) // same keys ZenMoney returns
  const base = accounts.get(A.card)!
  const edited = buildAccount({ ...form, title: 'Card', archive: true }, { user: 100001, now: 1796040001, base })
  assert.equal(edited.id, base.id)
  assert.equal(edited.syncID, base.syncID)
  assert.equal(edited.archive, true)
  // debt account: only flags and title change
  const debt = accounts.get(A.debt)!
  const dt = buildAccount({ ...form, type: 'cash', startBalance: '1', title: 'D' }, { user: 100001, now: 1, base: debt })
  assert.deepEqual(dt, { ...debt, title: 'D', inBalance: true, savings: false, archive: false, changed: 1 })
  // loan: the form round-trips its terms; edits change them
  const loan = accounts.get(A.loan)!
  assert.deepEqual(buildAccount(accountFormFrom(loan), { user: 100001, now: loan.changed, base: loan }), loan)
  const l = buildAccount({ ...accountFormFrom(loan), percent: '18,5', endDateOffset: '2', endDateOffsetInterval: 'year', payoffInterval: '' }, { user: 100001, now: 1, base: loan })
  assert.deepEqual([l.percent, l.endDateOffset, l.endDateOffsetInterval, l.payoffInterval, l.payoffStep], [18.5, 2, 'year', null, 0])
  // terms the form cannot show survive a rename; a loan cannot become a card
  const weekly = { ...loan, endDateOffsetInterval: 'week', payoffInterval: 'week', payoffStep: 2 }
  const renamed = buildAccount({ ...accountFormFrom(weekly), title: 'Renamed' }, { user: 100001, now: 1, base: weekly })
  assert.deepEqual([renamed.endDateOffsetInterval, renamed.payoffInterval, renamed.payoffStep], ['week', 'week', 2])
  assert.throws(() => buildAccount({ ...accountFormFrom(loan), type: 'ccard' }, { user: 100001, now: 1, base: loan }))
  const newLoan = buildAccount({ ...form, type: 'loan', startBalance: '100000', percent: '12', startDate: '2026-12-01' }, { user: 1, now: 1, newId: () => 'l' })
  assert.deepEqual([newLoan.balance, newLoan.startBalance, newLoan.percent, newLoan.payoffInterval], [0, 100000, 12, 'month'])
  assert.throws(() => buildAccount({ ...form, type: 'loan', percent: '' }, { user: 1, now: 1 }), /Interest/)
  assert.throws(() => buildAccount({ ...form, type: 'loan', percent: '5' }, { user: 1, now: 1 }), /start date/)
  assert.throws(() => buildAccount({ ...form, type: 'debt' }, { user: 1, now: 1 }))
  // a card keeps null terms
  assert.equal(buildAccount({ ...form, percent: '5' }, { user: 1, now: 1 }).percent, null)
  assert.throws(() => buildAccount({ ...form, startBalance: 'x' }, { user: 1, now: 1 }))
  assert.throws(() => buildAccount({ ...form, title: ' ' }, { user: 1, now: 1 }))
})
