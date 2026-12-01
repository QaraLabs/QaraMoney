import assert from 'node:assert/strict'
import { test } from 'node:test'
import { diffFull as d, ids } from '@qaramoney/zenmoney-api/fixtures/diff-full'
import {
  addInterval,
  buildRepeat,
  buildTransaction,
  combineToTransfer,
  formFrom,
  groupByDay,
  linkCandidates,
  matchesQuery,
  mergeDuplicates,
  parseAmount,
  planDeletion,
  repeatDates,
  searchText,
  shownAmount,
  summarize,
  toUnits,
  transactionKind,
  weekday,
  withCategory,
  type OperationForm,
} from './index.ts'

const accounts = new Map(d.account.map(a => [a.id, a]))
const txn = (n: number) => d.transaction.find(t => t.id.endsWith(String(n).padStart(12, '0')))!
const ctx = { user: 100001, now: 1796040000, accounts, merchants: d.merchant, newId: () => 'new-id' }
const A = ids.account

test('amounts typed in either locale', () => {
  assert.equal(parseAmount('1 234,56'), toUnits(1234.56))
  assert.equal(parseAmount('1234.56'), toUnits(1234.56))
  assert.equal(parseAmount('1,234.56'), toUnits(1234.56))
  assert.equal(parseAmount('1.234,5'), toUnits(1234.5))
  assert.equal(parseAmount('1 000'), toUnits(1000))
  assert.equal(parseAmount(',5'), toUnits(0.5))
  assert.equal(parseAmount('0.1'), 1000)
  assert.equal(parseAmount('1,234,567'), toUnits(1234567))
  assert.equal(parseAmount('1.234.567'), toUnits(1234567))
  assert.equal(parseAmount('1’234.56'), toUnits(1234.56))
  for (const bad of ['', 'abc', '1.23456', '.', '1e3']) assert.equal(parseAmount(bad), null, bad)
})

test('shown amounts are signed from the user side', () => {
  const shown = (n: number) => shownAmount(txn(n), transactionKind(txn(n), accounts), accounts)
  assert.equal(shown(5).units, -toUnits(12450.5))
  assert.equal(shown(6).units, toUnits(650000))
  assert.deepEqual(shown(8), { units: toUnits(30000), instrument: 10543 }) // own transfer: neutral
  assert.deepEqual(shown(10).also, { units: toUnits(100), instrument: 1 }) // KZT -> USD
  assert.deepEqual(shown(11).also, { units: -toUnits(12), instrument: 3 }) // paid in EUR
  assert.equal(shown(12).units, -toUnits(15000)) // lent
  assert.equal(shown(19).units, toUnits(10000)) // repaid to me
})

test('search by words, payee and amounts typed with spaces or commas', () => {
  const text = searchText(['Groceries', 'Steppe Card', 'Green Market', null], { income: 0, outcome: 12450.5 })
  assert.ok(matchesQuery(text, 'green groc'))
  assert.ok(matchesQuery(text, '12 450,50'))
  assert.ok(matchesQuery(text, '12450'))
  assert.ok(matchesQuery(text, ''))
  assert.ok(!matchesQuery(text, 'taxi'))
})

test('rows group by consecutive day', () => {
  const groups = groupByDay([{ date: '2026-11-30' }, { date: '2026-11-30' }, { date: '2026-11-29' }])
  assert.deepEqual(groups.map(g => [g.date, g.items.length]), [['2026-11-30', 2], ['2026-11-29', 1]])
})

test('form round trip keeps every existing transaction as it was', () => {
  for (const t of d.transaction) {
    if (t.deleted) continue
    const merchant = d.merchant.find(m => m.id === t.merchant)?.title
    const back = buildTransaction(formFrom(t, accounts, merchant), { ...ctx, base: t })
    const expected = { ...t, changed: ctx.now, payee: t.payee ?? merchant ?? null }
    if (t.tag === null || transactionKind(t, accounts) === 'transfer' || transactionKind(t, accounts) === 'debt') expected.tag = null
    assert.deepEqual(back, expected, t.id)
  }
})

test('new operations of every kind', () => {
  const form = (f: Partial<OperationForm>): OperationForm => ({ kind: 'expense', amount: '', toAmount: '', account: A.card, toAccount: null, debt: 'lent', tag: null, payee: '', date: '2026-11-30', comment: '', ...f })

  const e = buildTransaction(form({ amount: '1 234,5', tag: ids.tag.groceries, payee: 'green market', comment: ' weekly ' }), ctx)
  assert.equal(e.id, 'new-id')
  assert.equal(e.created, ctx.now)
  assert.deepEqual([e.income, e.outcome, e.incomeAccount, e.outcomeAccount, e.outcomeInstrument], [0, 1234.5, A.card, A.card, 10543])
  assert.deepEqual([e.tag, e.merchant, e.payee, e.comment, e.deleted, e.reminderMarker], [[ids.tag.groceries], ids.merchant.greenMarket, 'Green Market', 'weekly', false, null])

  const free = buildTransaction(form({ kind: 'income', amount: '10', payee: 'Someone new' }), ctx)
  assert.deepEqual([free.income, free.outcome, free.merchant, free.payee, free.tag], [10, 0, null, 'Someone new', null])

  const fx = buildTransaction(form({ kind: 'transfer', amount: '49500', toAccount: A.usdCard, toAmount: '100' }), ctx)
  assert.deepEqual([fx.outcome, fx.outcomeInstrument, fx.income, fx.incomeInstrument, fx.tag], [49500, 10543, 100, 1, null])
  assert.throws(() => buildTransaction(form({ kind: 'transfer', amount: '1', toAccount: A.usdCard }), ctx), /other currency/)
  assert.throws(() => buildTransaction(form({ kind: 'transfer', amount: '1', toAccount: A.card }), ctx), /two different/)

  const lent = buildTransaction(form({ kind: 'debt', amount: '500', account: A.wallet, payee: 'Alex' }), ctx)
  assert.deepEqual([lent.outcomeAccount, lent.incomeAccount, lent.outcome, lent.income, lent.merchant], [A.wallet, A.debt, 500, 500, ids.merchant.alex])
  const borrowed = buildTransaction(form({ kind: 'debt', debt: 'borrowed', amount: '500', account: A.usdCard, payee: 'Bob' }), ctx)
  assert.deepEqual([borrowed.outcomeAccount, borrowed.incomeAccount, borrowed.incomeInstrument, borrowed.outcomeInstrument], [A.debt, A.usdCard, 1, 1])
  assert.throws(() => buildTransaction(form({ kind: 'debt', amount: '5' }), ctx), /who the debt/)
  assert.throws(() => buildTransaction(form({ amount: '0' }), ctx), /greater than 0/)

  const fact = buildTransaction(form({ amount: '180000', tag: ids.tag.rent }), { ...ctx, reminderMarker: ids.marker.rentDec })
  assert.equal(fact.reminderMarker, ids.marker.rentDec)
})

test('editing the amount drops a stale foreign-currency amount', () => {
  const t = txn(11)
  const edited = buildTransaction({ ...formFrom(t, accounts), amount: '6000' }, { ...ctx, base: t })
  assert.deepEqual([edited.id, edited.outcome, edited.opOutcome, edited.opOutcomeInstrument], [t.id, 6000, null, null])
})

test('repeat: dates clamp to month end, first marker is the linked fact', () => {
  assert.equal(addInterval('2026-11-30', 'month', 3), '2027-02-28')
  assert.equal(addInterval('2028-02-29', 'year', 1), '2029-02-28')
  assert.equal(addInterval('2026-12-30', 'week', 1), '2027-01-06')
  const monthly = repeatDates('2026-11-30', { interval: 'month', step: 1, endDate: null })
  assert.equal(monthly.length, 13)
  assert.deepEqual([monthly[1], monthly[3], monthly[12]], ['2026-12-30', '2027-02-28', '2027-11-30'])
  assert.deepEqual(repeatDates('2026-11-30', { interval: 'day', step: 2, endDate: '2026-12-04' }), ['2026-11-30', '2026-12-02', '2026-12-04'])

  let n = 0
  const r = buildRepeat(txn(14), { interval: 'month', step: 1, endDate: '2027-01-31' }, () => `id-${n++}`)
  assert.deepEqual([r.reminder.interval, r.reminder.step, r.reminder.points, r.reminder.startDate, r.reminder.endDate], ['month', 1, [0], '2026-11-08', '2027-01-31'])
  assert.deepEqual(r.reminderMarker.map(m => [m.date, m.state]), [['2026-11-08', 'processed'], ['2026-12-08', 'planned'], ['2027-01-08', 'planned']])
  assert.equal(r.transaction.reminderMarker, r.reminderMarker[0]!.id)
  assert.equal(r.reminderMarker[1]!.outcome, 9870)
})

test('repeat on weekdays: day rule with step 7 and points from Monday', () => {
  assert.equal(weekday('2026-11-30'), 0) // Monday
  // Wednesday start, Mon + Fri
  assert.deepEqual(repeatDates('2026-12-02', { interval: 'week', step: 1, endDate: '2026-12-14', weekdays: [4, 0] }), ['2026-12-04', '2026-12-07', '2026-12-11', '2026-12-14'])
  let n = 0
  const r = buildRepeat({ ...txn(14), date: '2026-12-02' }, { interval: 'week', step: 2, endDate: '2026-12-31', weekdays: [2, 4] }, () => `id-${n++}`)
  assert.deepEqual([r.reminder.interval, r.reminder.step, r.reminder.points, r.reminder.startDate], ['day', 14, [2, 4], '2026-11-30'])
  assert.deepEqual(r.reminderMarker.map(m => [m.date, m.state]), [['2026-12-02', 'processed'], ['2026-12-04', 'planned'], ['2026-12-16', 'planned'], ['2026-12-18', 'planned'], ['2026-12-30', 'planned']])
  assert.equal(r.transaction.reminderMarker, r.reminderMarker[0]!.id)
  // the fact is on a day that is not picked: no marker is linked to it
  const off = buildRepeat({ ...txn(14), date: '2026-12-02' }, { interval: 'week', step: 1, endDate: null, weekdays: [4] })
  assert.ok(off.reminderMarker.every(m => m.state === 'planned'))
  assert.equal(off.transaction.reminderMarker, null)
  // only the start's own weekday: a plain weekly rule
  assert.deepEqual(buildRepeat({ ...txn(14), date: '2026-12-02' }, { interval: 'week', step: 1, endDate: null, weekdays: [2] }).reminder.points, [0])
})

test('bulk: category add / replace, merge, combine into transfer', () => {
  const t = { ...txn(5), tag: ['a'] }
  assert.deepEqual(withCategory(t, 'b', 'add').tag, ['a', 'b'])
  assert.deepEqual(withCategory(t, 'a', 'add').tag, ['a'])
  assert.deepEqual(withCategory({ ...t, tag: null }, 'b', 'add').tag, ['b'])
  assert.deepEqual(withCategory(t, 'b', 'replace').tag, ['b'])

  const older = { ...txn(5), created: 1, comment: null, qrCode: null }
  const newer = { ...txn(5), id: 'dup', created: 2, comment: 'from bank', qrCode: 'qr', reminderMarker: 'm' }
  const [kept, removed] = mergeDuplicates(newer, older)
  assert.deepEqual([kept.id, kept.comment, kept.qrCode, kept.reminderMarker, kept.deleted], [older.id, 'from bank', 'qr', 'm', false])
  assert.deepEqual([removed.id, removed.deleted, removed.reminderMarker], ['dup', true, null])
  assert.throws(() => mergeDuplicates(older, { ...newer, outcome: 1 }), /same accounts and amounts/)

  const out = { ...txn(5), tag: ['x'] } // expense on the card
  const inc = { ...txn(6), incomeAccount: A.wallet, outcomeAccount: A.wallet, income: 12450.5 }
  const [transfer, gone] = combineToTransfer(inc, out, accounts)
  assert.equal(transactionKind(transfer, accounts), 'transfer')
  assert.deepEqual([transfer.id, transfer.outcomeAccount, transfer.incomeAccount, transfer.outcome, transfer.income, transfer.tag], [out.id, out.outcomeAccount, A.wallet, out.outcome, 12450.5, null])
  assert.deepEqual([gone.id, gone.deleted], [inc.id, true])
  const linked = combineToTransfer(out, { ...inc, reminderMarker: 'plan' }, accounts)
  assert.deepEqual([linked[0].reminderMarker, linked[1].reminderMarker], ['plan', null])
  assert.throws(() => combineToTransfer(out, out, accounts), /one expense and one income/)
  assert.throws(() => combineToTransfer(out, { ...inc, incomeAccount: out.outcomeAccount, outcomeAccount: out.outcomeAccount }, accounts), /same account/)
})

test('link candidates: same kind and account, unlinked, nearest first', () => {
  const marker = d.reminderMarker.find(m => m.id === ids.marker.rentDec)!
  const near = { ...txn(5), id: 'near', date: addInterval(marker.date, 'day', 1), outcomeAccount: marker.outcomeAccount, incomeAccount: marker.incomeAccount, reminderMarker: null }
  const far = { ...near, id: 'far', date: addInterval(marker.date, 'day', -10) }
  const linked = { ...near, id: 'linked', reminderMarker: 'x' }
  const old = { ...near, id: 'old', date: addInterval(marker.date, 'day', -40) }
  assert.deepEqual(linkCandidates(marker, [far, linked, old, near], accounts).map(t => t.id), ['near', 'far'])
})

test('plan deletion: reminder and all its markers as tombstones, facts unlinked', () => {
  const r = buildRepeat(txn(14), { interval: 'month', step: 1, endDate: '2027-01-31' })
  const other = { ...r.reminderMarker[1]!, id: 'other', reminder: 'other' }
  const p = planDeletion(r.reminder.id, [...r.reminderMarker, other], [r.transaction, txn(5)], 100001)
  assert.deepEqual(p.deletion!.map(d => [d.object, d.id]), [['reminder', r.reminder.id], ...r.reminderMarker.map(m => ['reminderMarker', m.id])])
  assert.deepEqual(p.transaction!.map(t => [t.id, t.reminderMarker]), [[txn(14).id, null]])
  assert.equal(planDeletion(r.reminder.id, r.reminderMarker, [], 1).transaction, undefined)
})

test('summary: count, total and rounded average per key', () => {
  assert.deepEqual(summarize([{ key: 'a', units: -10 }, { key: 'b', units: 5 }, { key: 'a', units: -11 }]), [
    { key: 'a', count: 2, total: -21, average: -11 },
    { key: 'b', count: 1, total: 5, average: 5 },
  ])
})
