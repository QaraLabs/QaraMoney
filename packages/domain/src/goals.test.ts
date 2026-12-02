import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Account, Reminder, Tag, Transaction } from '@qaramoney/zenmoney-api'
import { accountsBalance, categorySpent, DATA_ACCOUNT_TITLE, findGoals, goalsWrite, monthsUntil, needsWantsSavings, parseGoals, payYourselfFirst, savingsStatus, type GoalsData, type SavingsGoal } from './goals.ts'
import { isServiceReminder, serviceIds } from './service.ts'

const data: GoalsData = {
  goals: [
    { kind: 'savings', id: 'g1', title: 'Trip', target: 1_000_0000, deadline: '2027-06-01', accountIds: ['acc'], start: 0 },
    { kind: 'category', id: 'g2', title: 'Cafe', tagId: 'cafe', monthlyTarget: 50_0000 },
  ],
  settings: { payYourselfFirstPercent: 10 },
}

test('goals round-trip through a service reminder on a hidden data account', () => {
  let n = 0
  const w = goalsWrite(data, { reminder: undefined, account: undefined }, { user: 7, currency: 1, now: 100, newId: () => `id${++n}` })
  const [account] = w.account!
  const [reminder] = w.reminder
  assert.ok(account && reminder)
  assert.deepEqual([account.title, account.archive, account.inBalance, account.startBalance, account.instrument], [DATA_ACCOUNT_TITLE, true, false, 0, 1])
  assert.deepEqual([reminder.income, reminder.outcome, reminder.interval, reminder.startDate, reminder.endDate, reminder.incomeAccount], [1, 0, null, '2020-01-01', '2020-01-01', account.id])
  assert.equal(isServiceReminder(reminder), true)
  const ids = serviceIds([reminder], [account])
  assert.ok(ids.accounts.has(account.id) && ids.reminders.has(reminder.id))

  const other = { ...reminder, id: 'other', changed: 200, comment: '{"type":"someone.else","x":1}' } as Reminder
  const found = findGoals([other, reminder], new Map([[account.id, account]]))
  assert.equal(found.reminder?.id, reminder.id, 'other clients’ service reminders are ignored')
  assert.deepEqual(found.data, data)
  const again = goalsWrite({ ...data, goals: [] }, found, { user: 7, currency: 1, now: 300 })
  assert.equal(again.account, undefined)
  assert.deepEqual([again.reminder[0]!.id, again.reminder[0]!.changed, parseGoals(again.reminder[0]!.comment)?.goals], [reminder.id, 300, []])
})

test('parseGoals drops malformed goals and foreign data', () => {
  assert.equal(parseGoals('{"type":"x"}'), null)
  assert.equal(parseGoals('not json'), null)
  const p = parseGoals('{"type":"qaramoney.goals","goals":[{"kind":"savings","id":"a","title":"t","target":1.5,"start":0,"deadline":null,"accountIds":[]},{"kind":"category","id":"b","title":"c","tagId":"x","monthlyTarget":5}],"settings":{"payYourselfFirstPercent":500}}')
  assert.deepEqual(p, { goals: [{ kind: 'category', id: 'b', title: 'c', tagId: 'x', monthlyTarget: 5 }], settings: { payYourselfFirstPercent: 0 } })
})

test('savings progress, needed per month and ETA', () => {
  const g = data.goals[0] as SavingsGoal
  assert.equal(monthsUntil('2026-12-02', '2027-06-01'), 6)
  assert.equal(monthsUntil('2026-12-02', '2027-06-05'), 7)
  // saved 400 of 1000, 150 in the last 3 months (pace 50/month)
  const s = savingsStatus({ ...g, start: 100_0000 }, 500_0000, 350_0000, '2026-12-02')
  assert.deepEqual(s, { saved: 400_0000, left: 600_0000, percent: 40, perMonth: 100_0000, eta: '2027-12-02' })
  assert.deepEqual(savingsStatus(g, 1_200_0000, 0, '2026-12-02'), { saved: 1_200_0000, left: 0, percent: 100, perMonth: null, eta: null })
  assert.equal(savingsStatus(g, 10_0000, 20_0000, '2026-12-02').eta, null, 'not saving: no ETA')
  assert.equal(savingsStatus(g, 0, 0, '2027-07-01').perMonth, 1_000_0000, 'past deadline: everything now')
})

test('accounts balance now and before a date, in the target currency', () => {
  const accounts = new Map([['acc', { id: 'acc', type: 'cash', startBalance: 10, instrument: 2 } as Account]])
  const tx = (date: string, income: number) => ({ id: date, date, incomeAccount: 'acc', outcomeAccount: 'acc', income, outcome: 0, deleted: false }) as Transaction
  const input = { accounts, transactions: [tx('2026-08-01', 5), tx('2026-11-01', 20)], instruments: new Map([[1, { rate: 1 }], [2, { rate: 2 }]]), currency: 1 }
  assert.equal(accountsBalance(['acc', 'gone'], input), 70_0000)
  assert.equal(accountsBalance(['acc'], input, '2026-09-02'), 30_0000)
})

test('category spending, pay yourself first and 50/30/20', () => {
  const tags = new Map<string, Pick<Tag, 'parent' | 'required'>>([
    ['cafe', { parent: null, required: false }],
    ['coffee', { parent: 'cafe', required: false }],
    ['rent', { parent: null, required: null }],
  ])
  const byTag = new Map([
    ['cafe', { income: 0, outcome: 30_0000 }],
    ['coffee', { income: 0, outcome: 5_0000 }],
    ['rent', { income: 0, outcome: 400_0000 }],
    [null, { income: 1000_0000, outcome: 15_0000 }],
  ])
  assert.equal(categorySpent('cafe', byTag, tags), 35_0000)
  assert.deepEqual(payYourselfFirst(1000_0000, 450_0000, 10), { target: 100_0000, saved: 550_0000, rate: 55 })
  assert.equal(payYourselfFirst(0, 10, 10).rate, null)
  const split = needsWantsSavings({ income: 1000_0000, outcome: 450_0000, byTag }, tags)
  assert.deepEqual(split, { needs: 415_0000, wants: 35_0000, savings: 550_0000, percent: { needs: 42, wants: 4, savings: 55 } })
})
