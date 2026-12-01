import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Account, Reminder } from '@qaramoney/zenmoney-api'
import { isServiceReminder, serviceIds } from './service.ts'

const r = (id: string, acc: string, income: number, comment: string | null) =>
  ({ id, incomeAccount: acc, outcomeAccount: acc, income, outcome: 0, comment }) as Reminder

test('service reminders and their account are detected', () => {
  assert.equal(isServiceReminder(r('a', 'x', 1, '{"type":"goals","payload":{}}')), true)
  assert.equal(isServiceReminder(r('b', 'x', 1, 'rent')), false)
  assert.equal(isServiceReminder(r('c', 'x', 5000, '{"type":"x"}')), false)
  assert.equal(isServiceReminder(r('d', 'x', 1, '{broken')), false)
  const ids = serviceIds(
    [r('a', 'svc', 1, '{"type":"goals"}'), r('b', 'card', 1, '{"type":"goals"}'), r('c', 'card', 100, null)],
    [{ id: 'svc', balance: 0 }, { id: 'card', balance: 0 }] as Account[],
  )
  assert.deepEqual([...ids.reminders], ['a', 'b'])
  assert.deepEqual([...ids.accounts], ['svc'])
})
