import assert from 'node:assert/strict'
import { test } from 'node:test'
import { diffFull as d, ids } from '@qaramoney/zenmoney-api/fixtures/diff-full'
import { aggregateFlows, convertUnits, flowBreakdown, flowMovers, monthPeriod, monthTotals, rankGroups, shiftPeriod, squarify, toUnits, type AnalyticsFilter } from './index.ts'

const input = {
  transactions: d.transaction,
  accounts: new Map(d.account.map(a => [a.id, a])),
  tags: new Map(d.tag.map(t => [t.id, t])),
  merchants: new Map(d.merchant.map(m => [m.id, m])),
  instruments: new Map(d.instrument.map(i => [i.id, i])),
  currency: 10543,
}
const months = [monthPeriod('2026-10'), monthPeriod('2026-11')]
const base: AnalyticsFilter = { side: 'expense', groupBy: 'category', accounts: null, tags: null, transfers: false, debts: false }
const T = ids.tag
const A = ids.account
const usd = (v: number) => convertUnits(toUnits(v), 80.5, 0.1612)

test('expenses by category and month match month totals', () => {
  const agg = aggregateFlows(input, base, months)
  assert.deepEqual(agg.months, ['2026-10', '2026-11'])
  months.forEach((p, i) => assert.equal(agg.totals[i], monthTotals(input, p).outcome))
  const nov = flowBreakdown(agg, 1, 0)
  assert.deepEqual(nov.map(g => g.title), ['Home', 'Food', 'Transport'])
  const home = nov[0]!
  assert.equal(home.units, toUnits(180000) + toUnits(23456.78) + usd(18.99))
  assert.equal(home.previous, toUnits(180000))
  assert.equal(home.count, 3)
  assert.deepEqual(home.children.map(c => c.title), ['Rent', 'Utilities'])
  // Food had only cafe in October: groceries is new, cafe fell to zero but is kept
  const food = nov[1]!
  assert.equal(food.units, toUnits(9870) + toUnits(4500))
  assert.deepEqual(food.children.map(c => [c.title, c.units]), [['Groceries', toUnits(14370)], ['Cafe', 0]])
  const { grew, fell } = flowMovers(flowBreakdown(agg, 1, 0))
  assert.deepEqual(grew.map(g => g.title), ['Home', 'Transport'])
  assert.deepEqual(fell.map(g => g.title), ['Food'])
})

test('places use the merchant, then the payee; the rest is "No place"', () => {
  const nov = flowBreakdown(aggregateFlows(input, { ...base, groupBy: 'place' }, months), 1, 0)
  assert.deepEqual(
    nov.filter(g => g.units > 0).map(g => [g.title, g.units]),
    [['Landlord', toUnits(180000)], ['City Utilities', toUnits(23456.78)], ['No place', toUnits(4500) + usd(18.99)], ['Green Market', toUnits(9870)], ['City Taxi', toUnits(2350)]],
  )
  assert.ok(nov.every(g => g.children.length === 0))
})

test('income side, account and category filters, transfers and debts', () => {
  const income = aggregateFlows(input, { ...base, side: 'income' }, months)
  assert.equal(income.totals[1], monthTotals(input, months[1]!).income)
  const wallet = aggregateFlows(input, { ...base, accounts: new Set([A.wallet]) }, months)
  assert.deepEqual(wallet.totals, [toUnits(3200), toUnits(4500)])
  const food = aggregateFlows(input, { ...base, tags: new Set([T.food]), transfers: true }, months)
  assert.deepEqual(food.totals, [toUnits(12450.5) + toUnits(3200) + toUnits(5940.25), toUnits(14370)])
  const all = aggregateFlows(input, { ...base, transfers: true, debts: true }, months)
  const oct = flowBreakdown(all, 0, 0)
  const transfers = oct.find(g => g.key === 'transfer')!
  assert.equal(transfers.units, toUnits(30000) + toUnits(25000) + toUnits(49500))
  assert.deepEqual(transfers.children.map(c => c.title), ['To Altyn USD', 'To Wallet', 'To Altyn Loan'])
  assert.equal(oct.find(g => g.key === 'debt')!.units, toUnits(15000)) // lent to Alex
  // Alex paying back is income, not a negative expense
  assert.equal(flowBreakdown(all, 1, 0).find(g => g.key === 'debt')?.units ?? 0, 0)
  const back = aggregateFlows(input, { ...base, side: 'income', debts: true }, months)
  assert.equal(flowBreakdown(back, 1, 0).find(g => g.key === 'debt')!.units, toUnits(10000))
})

test('a compare range and the window ranking', () => {
  const nov = months[1]!
  const agg = aggregateFlows(input, base, [shiftPeriod(nov, -1), nov], { start: '2026-10-01', end: '2026-10-10' })
  assert.equal(agg.compareTotal, toUnits(180000) + toUnits(12450.5))
  assert.equal(flowBreakdown(agg, 1, 'compare').find(g => g.title === 'Home')!.previous, toUnits(180000))
  assert.deepEqual(rankGroups(agg).map(g => [g.title, g.values.length]), [['Home', 2], ['Food', 2], ['Transport', 2]])
})

test('squarified treemap tiles the box with proportional, non-overlapping rects', () => {
  const values = [6, 6, 4, 3, 2, 2, 1, 0]
  const rects = squarify(values, 6, 4)
  assert.deepEqual(rects[7], { x: 0, y: 0, w: 0, h: 0 })
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-9
  rects.forEach((r, i) => {
    assert.ok(near(r.w * r.h, values[i]!), `area ${i}`)
    assert.ok(r.x >= -1e-9 && r.y >= -1e-9 && r.x + r.w <= 6 + 1e-9 && r.y + r.h <= 4 + 1e-9, `inside ${i}`)
  })
  for (let i = 0; i < 7; i++)
    for (let j = i + 1; j < 7; j++) {
      const [a, b] = [rects[i]!, rects[j]!]
      const overlap = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 1e-9 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 1e-9
      assert.ok(!overlap, `${i} and ${j} overlap`)
    }
  // the paper's example: the first two tiles are squares-ish (aspect <= 2)
  for (const r of rects.slice(0, 2)) assert.ok(Math.max(r.w / r.h, r.h / r.w) <= 2)
  assert.deepEqual(squarify([], 1, 1), [])
})
