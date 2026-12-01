import assert from 'node:assert/strict'
import { test } from 'node:test'
import { en } from './en.ts'
import { t } from './index.ts'
import { ru } from './ru.ts'

test('en and ru have the same keys, plural messages in both', () => {
  assert.deepEqual(Object.keys(ru).sort(), Object.keys(en).sort())
  for (const k of Object.keys(en) as (keyof typeof en)[]) assert.equal(typeof ru[k], typeof en[k], k)
})

test('interpolation and Russian plural forms', () => {
  assert.equal(t('n.operations', { count: 1 }, 'en'), '1 operation')
  assert.equal(t('n.operations', { count: 5 }, 'en'), '5 operations')
  assert.equal(t('n.operations', { count: 1 }, 'ru'), '1 операция')
  assert.equal(t('n.operations', { count: 3 }, 'ru'), '3 операции')
  assert.equal(t('n.operations', { count: 5 }, 'ru'), '5 операций')
  assert.equal(t('n.operations', { count: 21 }, 'ru'), '21 операция')
  assert.equal(t('n.operations', { count: 12 }, 'ru'), '12 операций')
})
