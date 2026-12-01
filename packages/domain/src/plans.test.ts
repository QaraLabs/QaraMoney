import assert from 'node:assert/strict'
import { test } from 'node:test'
import { diffFull, ids } from '@qaramoney/zenmoney-api/fixtures/diff-full'
import { convertUnits, toUnits } from './money.ts'
import { monthPeriod } from './period.ts'
import { buildBudget, monthPlan, type PlanInput } from './plans.ts'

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
  assert.deepEqual(p.transfers, { budget: 0, locked: false, plan: u(25000), actual: u(25000), planned: 0, markers: u(25000) })
  assert.equal(p.total.plan, u(60000) + u(20000) + u(180000) + u(25000))
})

test('December: plans come from planned markers only', () => {
  const p = monthPlan(input, monthPeriod('2026-12'), 'outcome')
  assert.deepEqual(p.byTag.get(T.rent), { budget: 0, locked: false, plan: u(180000), actual: 0, planned: u(180000), markers: u(180000) })
  assert.equal(p.byTag.get(T.gifts)?.planned, u(25000))
  assert.equal(p.transfers.plan, 0, 'planned transfer is not plan yet')
  assert.equal(p.transfers.planned, u(25000))
  assert.equal(p.total.planned, u(180000) + u(25000) + u(25000))
})

test('November income and incoming debt repayment; monthStartDay shifts the window', () => {
  const p = monthPlan(input, monthPeriod('2026-11'), 'income')
  assert.deepEqual(p.byTag.get(T.salary), { budget: u(650000), locked: true, plan: u(650000), actual: u(650000), planned: 0, markers: 0 })
  assert.equal(p.byTag.get(T.interest)?.actual, u(6114.25))
  assert.equal(p.transfers.actual, u(10000))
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
