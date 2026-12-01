import assert from 'node:assert/strict'
import { test } from 'node:test'
import { diffFull, ids } from '@qaramoney/zenmoney-api/fixtures/diff-full'
import { convertUnits, toUnits } from './money.ts'
import { monthPeriod } from './period.ts'
import { buildBudget, copyBudgets, monthPlan, periodCashflow, presetPlan, type PlanInput } from './plans.ts'

const T = ids.tag
const KZT = 10543
const input: PlanInput = {
  transactions: diffFull.transaction,
  markers: diffFull.reminderMarker,
  budgets: diffFull.budget,
  accounts: new Map(diffFull.account.map(a => [a.id, a])),
  instruments: new Map(diffFull.instrument.map(i => [i.id, i])),
  currency: KZT,
}
const u = toUnits

test('November expenses: locked budgets, unlocked budget plus processed marker, transfers', () => {
  const p = monthPlan(input, monthPeriod('2026-11'), 'outcome')
  assert.deepEqual(p.byTag.get(T.groceries), { budget: u(60000), locked: true, plan: u(60000), actual: u(9870) + u(4500), planned: 0, markers: 0 })
  assert.equal(p.byTag.get(T.cafe)?.actual, 0, 'deleted row ignored')
  assert.deepEqual(p.byTag.get(T.rent), { budget: 0, locked: false, plan: u(180000), actual: u(180000), planned: 0, markers: u(180000) })
  assert.equal(p.byTag.get(T.taxi)?.plan, 0)
  assert.equal(p.byTag.get(T.utilities)?.actual, convertUnits(u(18.99), 80.5, 0.1612) + u(23456.78))
  assert.equal(p.byTag.has(T.salary), false, 'income tags not in expense mode')
  // card -> loan payment, linked to a processed marker; no debt leaves the balance in November
  assert.deepEqual(p.transfers.credits, { budget: 0, locked: false, plan: u(25000), actual: u(25000), planned: 0, markers: u(25000) })
  assert.equal(p.total.plan, u(60000) + u(20000) + u(180000) + u(25000))
})

test('December: plans come from planned markers only', () => {
  const p = monthPlan(input, monthPeriod('2026-12'), 'outcome')
  assert.deepEqual(p.byTag.get(T.rent), { budget: 0, locked: false, plan: u(180000), actual: 0, planned: u(180000), markers: u(180000) })
  assert.equal(p.byTag.get(T.gifts)?.planned, u(25000))
  assert.equal(p.transfers.credits.plan, 0, 'planned transfer is not plan yet')
  assert.equal(p.transfers.credits.planned, u(25000))
  assert.equal(p.left, u(180000) + u(25000), 'what is left of the plans')
  assert.equal(p.ahead, u(180000) + u(25000) + u(25000), 'plus the planned transfer that has no plan yet')
  assert.equal(p.total.planned, u(180000) + u(25000) + u(25000))
})

test('November income and incoming debt repayment; monthStartDay shifts the window', () => {
  const p = monthPlan(input, monthPeriod('2026-11'), 'income')
  assert.deepEqual(p.byTag.get(T.salary), { budget: u(650000), locked: true, plan: u(650000), actual: u(650000), planned: 0, markers: 0 })
  assert.equal(p.byTag.get(T.interest)?.actual, u(6114.25))
  assert.equal(p.transfers.debts.actual, u(10000))
  // period 2026-11 with start day 10: Nov 10 .. Dec 9, so the Nov 1 interest falls out
  assert.equal(monthPlan(input, monthPeriod('2026-11', 10), 'income').byTag.get(T.interest), undefined)
})

test('buildBudget stores plan minus markers unlocked, locks below the markers, clears to 0 unlocked', () => {
  const e = { user: 1, tag: T.rent, period: { month: '2026-12' }, mode: 'outcome' as const, markers: u(180000), now: 99 }
  const b = buildBudget(undefined, { ...e, plan: u(200000.5) })
  assert.deepEqual(b, { user: 1, changed: 99, date: '2026-12-01', tag: T.rent, income: 0, outcome: 20000.5, incomeLock: false, outcomeLock: false, isIncomeForecast: false, isOutcomeForecast: false })
  const low = buildBudget({ ...b, income: 7, incomeLock: true }, { ...e, plan: u(1000) })
  assert.equal(low.outcome, 1000)
  assert.equal(low.outcomeLock, true)
  assert.equal(low.income, 7, 'other side kept')
  const cleared = buildBudget(low, { ...e, plan: null })
  assert.equal(cleared.outcome, 0)
  assert.equal(cleared.outcomeLock, false)
  assert.equal(buildBudget(undefined, { ...e, mode: 'income', markers: 0, plan: u(5) }).income, 5)
})

test('parent groups: children sum without a parent row; a parent row is the group plan, never added twice', () => {
  const tags = new Map(diffFull.tag.map(t => [t.id, t]))
  const nov = monthPeriod('2026-11')
  const p = monthPlan({ ...input, tags }, nov, 'outcome')
  assert.equal(p.groups.get(T.food)?.plan, u(60000) + u(20000), 'no Food row: Σ children')
  assert.equal(p.groups.get(T.food)?.actual, u(9870) + u(4500))
  assert.equal(p.groups.get(T.home)?.plan, u(180000))
  assert.equal(p.total.plan, u(60000) + u(20000) + u(180000) + u(25000), 'same total as without groups')

  const foodRow = { ...diffFull.budget[0]!, date: '2026-11-01', tag: T.food, outcome: 100000, outcomeLock: true }
  const withRow = monthPlan({ ...input, tags, budgets: [...diffFull.budget, foodRow] }, nov, 'outcome')
  assert.equal(withRow.groups.get(T.food)?.plan, u(100000), 'parent row replaces the children sum')
  assert.equal(withRow.byTag.get(T.groceries)?.plan, u(60000), 'children keep their own plans')
  assert.equal(withRow.total.plan, u(100000) + u(180000) + u(25000), 'not 100000 + 80000')
  assert.equal(withRow.left, u(100000) - u(9870) - u(4500), 'left per top-level line; rent and loan fully spent')

  // unlocked parent row adds the markers of the whole group (rent marker belongs to Home via its child)
  const homeRow = { ...foodRow, tag: T.home, outcome: 5000, outcomeLock: false }
  assert.equal(monthPlan({ ...input, tags, budgets: [...diffFull.budget, homeRow] }, nov, 'outcome').groups.get(T.home)?.plan, u(5000) + u(180000))
})

test('includePlanned false: plans ignore markers', () => {
  const p = monthPlan({ ...input, includePlanned: false }, monthPeriod('2026-11'), 'outcome')
  assert.equal(p.byTag.get(T.rent)?.plan, 0)
  assert.equal(p.transfers.credits.plan, 0)
  assert.equal(p.byTag.get(T.groceries)?.plan, u(60000))
})

test('buildBudget locks a positive plan equal to the markers instead of writing 0', () => {
  const b = buildBudget(undefined, { user: 1, tag: T.food, period: { month: '2026-12' }, mode: 'outcome', plan: u(300), markers: u(300), now: 1 })
  assert.equal(b.outcome, 300)
  assert.equal(b.outcomeLock, true)
  const exact = buildBudget(undefined, { user: 1, tag: T.food, period: { month: '2026-12' }, mode: 'outcome', plan: u(500), markers: u(300), exact: true, now: 1 })
  assert.deepEqual([exact.outcome, exact.outcomeLock], [500, true])
})

test('copyBudgets copies one side of last month onto this month, skipping equal rows', () => {
  const rows = copyBudgets(diffFull.budget, { month: '2026-11' }, { month: '2026-12' }, 'outcome', { user: 1, now: 7 })
  assert.deepEqual(rows.map(r => [r.tag, r.date, r.outcome, r.outcomeLock, r.income, r.changed]), [
    [T.groceries, '2026-12-01', 60000, true, 0, 7],
    [T.cafe, '2026-12-01', 20000, true, 0, 7],
  ])
  assert.equal(copyBudgets(diffFull.budget, { month: '2026-10' }, { month: '2026-11' }, 'outcome', { user: 1, now: 7 }).length, 0, 'already equal')
})

test('presetPlan', () => {
  const history = [u(100), u(200), u(301), u(400)]
  assert.equal(presetPlan('last', history, { plan: 0, actual: 0 }), u(400))
  assert.equal(presetPlan('avg3', history, { plan: 0, actual: 0 }), u(300), '(200+301+400)/3 = 300.33 -> 300')
  assert.equal(presetPlan('avg12', history, { plan: 0, actual: 0 }), u(83), 'missing months count as 0')
  assert.equal(presetPlan('cover', history, { plan: u(50), actual: u(70) }), u(70))
  assert.equal(presetPlan('cover', history, { plan: u(90), actual: u(70) }), u(90))
})

test('periodCashflow: opening balance, daily actual and planned deltas of in-balance accounts', () => {
  const cf = periodCashflow({ ...input, accounts: new Map(diffFull.account.map(a => [a.id, a])) }, monthPeriod('2026-12'), '2026-12-10')
  assert.equal(cf.days.length, 31)
  // the opening balance equals Σ in-balance account balances as of Nov 30 (no December operations in the fixture)
  const inBalance = diffFull.account.filter(a => a.inBalance && !a.archive)
  const rates = new Map(diffFull.instrument.map(i => [i.id, i.rate]))
  const expected = inBalance.reduce((s, a) => s + convertUnits(u(a.balance), rates.get(a.instrument)!, rates.get(KZT)!), 0)
  assert.ok(Math.abs(cf.opening - expected) <= inBalance.length, `${cf.opening} vs ${expected}`)
  const planned = new Map(cf.days.filter(d => d.planned).map(d => [d.date, d.planned]))
  assert.equal(planned.get('2026-12-10'), -u(180000), 'overdue rent moves to today')
  assert.equal(planned.get('2026-12-15'), -u(25000), 'loan payment leaves the balance')
  assert.equal(planned.get('2026-12-20'), -u(25000))
})
