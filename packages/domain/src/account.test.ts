import assert from 'node:assert/strict'
import { test } from 'node:test'
import { diffFull as d, ids } from '@qaramoney/zenmoney-api/fixtures/diff-full'
import { accountBalance, annuity, balanceCorrection, balanceHistory, loanSchedule, runway, summarizeAccounts, termEnd, toUnits } from './index.ts'

const A = ids.account
const account = (id: string) => d.account.find(a => a.id === id)!

test('balance history is rebuilt backwards and ends at the current balance', () => {
  const card = account(A.card)
  const h = balanceHistory(card, d.transaction, { start: '2026-06-01', end: '2026-12-01' })
  assert.equal(h.days.length, h.balances.length)
  assert.equal(h.days[0], '2026-06-01')
  assert.equal(h.balances.at(-1), accountBalance(card, d.transaction))
  // the day before the loan disbursement (2026-06-15) it lacked those 400 000
  const i = h.days.indexOf('2026-06-15')
  assert.equal(h.balances[i]! - h.balances[i - 1]!, toUnits(400000))
  // a range that ends before later operations does not include them
  const early = balanceHistory(card, d.transaction, { start: '2026-06-14', end: '2026-06-16' })
  assert.deepEqual(early.balances, [h.balances[i - 1], h.balances[i]])
})

test('balance correction: income up, expense down, nothing when equal', () => {
  const ctx = { user: 1, now: 2, date: '2026-12-01', newId: () => 'c' }
  const card = account(A.card)
  const up = balanceCorrection(card, toUnits(100), toUnits(150.5), ctx)!
  assert.deepEqual([up.incomeAccount, up.outcomeAccount, up.income, up.outcome, up.tag, up.comment], [card.id, card.id, 50.5, 0, null, 'Balance correction'])
  const down = balanceCorrection(card, toUnits(100), toUnits(-20), ctx)!
  assert.deepEqual([down.income, down.outcome, down.outcomeInstrument], [0, 120, card.instrument])
  assert.equal(balanceCorrection(card, 5, 5, ctx), null)
})

test('annuity: equal payments, exact principal, textbook payment', () => {
  const p = annuity(toUnits(1_200_000), 0.01, 12)
  assert.equal(p.length, 12)
  assert.ok(Math.abs(p[0]!.payment - toUnits(106618.55)) <= 50) // textbook value is rounded to cents
  assert.equal(p.reduce((s, x) => s + x.principal, 0), toUnits(1_200_000))
  assert.equal(p.at(-1)!.remaining, 0)
  assert.ok(Math.abs(p.at(-1)!.payment - p[0]!.payment) < 100)
  assert.deepEqual(annuity(toUnits(1200), 0, 3).map(x => x.payment), [toUnits(400), toUnits(400), toUnits(400)])
  assert.deepEqual(annuity(0, 0.01, 3), [])
})

test('loan schedule: monthly dates after today until the term end', () => {
  const loan = account(A.loan)
  assert.equal(termEnd(loan), '2028-06-15')
  const s = loanSchedule(loan, toUnits(350000), '2026-11-30')
  assert.equal(s.length, 19)
  assert.deepEqual([s[0]!.date, s.at(-1)!.date], ['2026-12-15', '2028-06-15'])
  assert.equal(s[0]!.interest, Math.round(toUnits(350000) * (0.219 / 12)))
  assert.equal(s.at(-1)!.remaining, 0)
  assert.deepEqual(loanSchedule(account(A.deposit), toUnits(1), '2026-11-30'), [])
  assert.deepEqual(loanSchedule(loan, 0, '2026-11-30'), [])
})

test('runway: liquid in-balance money over average monthly expenses', () => {
  const instruments = new Map(d.instrument.map(i => [i.id, i]))
  const summary = summarizeAccounts({ accounts: d.account, transactions: d.transaction, instruments, currency: 10543 })
  const r = runway(summary, [toUnits(100000), toUnits(300000)])
  const liquid = summary.groups.filter(g => g.group === 'accounts' || g.group === 'savings').flatMap(g => g.rows).filter(x => x.account.inBalance).reduce((s, x) => s + x.converted, 0)
  assert.equal(r.liquid, liquid)
  assert.equal(r.months, Math.round((liquid / toUnits(200000)) * 10) / 10)
  assert.equal(runway(summary, []).months, null)
})
