import assert from 'node:assert/strict'
import { test } from 'node:test'
import { diffFull as d, ids } from '@qaramoney/zenmoney-api/fixtures/diff-full'
import { hexToColor, relinkMerchant, relinkTag, restorePlan, tagHex, tagIcon, tagTree, transactionsCsv } from './index.ts'

const T = ids.tag

test('tag colours round-trip and the tree lists children after their parent', () => {
  assert.equal(tagHex(16497408), '#fbbb00')
  assert.equal(hexToColor('#fbbb00'), 16497408)
  assert.equal(tagHex(null), null)
  const tree = tagTree([
    { id: 'c', title: 'Cafe', parent: 'f' },
    { id: 'f', title: 'Food', parent: null },
    { id: 'a', title: 'Auto', parent: null },
    { id: 'o', title: 'Orphan', parent: 'gone' },
  ])
  assert.deepEqual(tree.map(r => `${r.depth}${r.tag.id}`), ['0a', '0f', '1c', '0o'])
})

test('relinkTag rewrites live operations only and drops an emptied tag list to null', () => {
  const rows = {
    transaction: [
      { id: '1', deleted: false, tag: ['x', 'y'] },
      { id: '2', deleted: false, tag: ['x'] },
      { id: '3', deleted: true, tag: ['x'] },
      { id: '4', deleted: false, tag: ['z'] },
    ],
    reminder: [{ id: 'r', tag: ['x'] }],
    reminderMarker: [{ id: 'm', state: 'deleted', tag: ['x'] }],
  }
  const to = relinkTag(rows, 'x', 'y')
  assert.deepEqual(to.transaction.map(r => r.tag), [['y'], ['y']])
  assert.deepEqual(to.reminder.map(r => r.tag), [['y']])
  assert.deepEqual(to.reminderMarker, [])
  assert.deepEqual(relinkTag(rows, 'x', null).transaction.map(r => r.tag), [['y'], null])
})

test('relinkMerchant moves the payee only when it was the old title', () => {
  const rows = {
    transaction: [
      { id: '1', deleted: false, merchant: 'a', payee: 'Shop A' },
      { id: '2', deleted: false, merchant: 'a', payee: 'SHOP A 123 ALMATY' },
      { id: '3', deleted: false, merchant: 'b', payee: 'Shop B' },
    ],
    reminder: [],
    reminderMarker: [{ id: 'm', state: 'planned', merchant: 'a', payee: null }],
  }
  const merged = relinkMerchant(rows, { id: 'a', title: 'shop a' }, { id: 'b', title: 'Shop B' })
  assert.deepEqual(merged.transaction.map(r => [r.id, r.merchant, r.payee]), [['1', 'b', 'Shop B'], ['2', 'b', 'SHOP A 123 ALMATY']])
  assert.deepEqual(merged.reminderMarker.map(r => r.payee), ['Shop B'])
  // rename: same id, only rows whose payee changes
  const renamed = relinkMerchant(rows, { id: 'a', title: 'Shop A' }, { id: 'a', title: 'Shop Alpha' })
  assert.deepEqual(renamed.transaction.map(r => r.id), ['1'])
})

test('CSV export: ZenMoney layout, exact decimals, quoting and no formulas', () => {
  const ctx = {
    accounts: new Map(d.account.map(a => [a.id, a])),
    tags: new Map(d.tag.map(t => [t.id, t])),
    merchants: new Map(d.merchant.map(m => [m.id, m])),
    instruments: new Map(d.instrument.map(i => [String(i.id), i])),
  }
  const base = d.transaction.find(t => !t.deleted && t.tag?.[0] === T.groceries && t.outcome > 0)!
  const tricky = { ...base, id: 'x', comment: '=HYPERLINK("a;b")', payee: ' \t+cmd', outcome: 1234.5 }
  const csv = transactionsCsv([tricky, { ...base, id: 'y', deleted: true }], ctx, base.date, base.date)
  const [head, row, end] = csv.split('\r\n')
  assert.ok(head!.startsWith('﻿date;categoryName;payee;comment;outcomeAccountName;outcome;'))
  assert.equal(end, '')
  const cells = row!.split(';')
  assert.equal(cells[0], base.date)
  assert.equal(cells[1], 'Food / Groceries')
  assert.ok(row!.includes(`"'=HYPERLINK(""a;b"")"`))
  assert.equal(cells[2], "' \t+cmd", 'a formula after leading blanks is neutralised too')
  assert.ok(row!.includes(';1234.5;'))
  assert.equal(csv.split('\r\n').length, 3) // header, one live row, trailing newline
})

test('category icons: known ZenMoney ids, then a word match, else none', () => {
  assert.equal(tagIcon('3002_cars'), '🚗')
  assert.equal(tagIcon('1234_give_money'), '💰')
  assert.equal(tagIcon('9999_unknown_thing'), null)
  assert.equal(tagIcon(null), null)
})

test('restore plan: new, changed, unchanged; never deletes, never another user or service rows', () => {
  const current = d as unknown as Record<string, Record<string, unknown>[]>
  const tx = d.transaction.filter(t => !t.deleted)
  const file = {
    serverTimestamp: 1,
    data: {
      user: d.user,
      instrument: [{ id: 1, rate: 999 }], // reference data is never restored
      tag: [{ ...d.tag[0]!, changed: 5 }, { ...d.tag[1]!, title: 'Renamed' }, { ...d.tag[2]!, id: 'new-tag' }],
      transaction: [{ ...tx[0]!, deleted: true }, { ...tx[1]!, user: 42 }],
      reminder: [{ id: 'svc', user: d.user[0]!.id }],
      // balance moves with operations: an old one is no change, and a renamed account keeps today's balance
      account: [{ ...d.account[0]!, balance: 1 }, { ...d.account[1]!, title: 'Old name', balance: 2 }],
    },
  }
  const plan = restorePlan(file, current, { reminders: new Set(['svc']), accounts: new Set() })
  assert.deepEqual(plan.map(p => p.name), ['account', 'tag', 'merchant', 'budget', 'reminder', 'reminderMarker', 'transaction'])
  const tag = plan.find(p => p.name === 'tag')!
  assert.deepEqual([tag.added.map(r => r.id), tag.changed.map(r => r.title), tag.unchanged], [['new-tag'], ['Renamed'], 1])
  const account = plan.find(p => p.name === 'account')!
  assert.deepEqual([account.unchanged, account.changed.map(r => [r.title, r.balance])], [1, [['Old name', d.account[1]!.balance]]])
  assert.equal(plan.find(p => p.name === 'transaction')!.skipped, 2)
  assert.equal(plan.find(p => p.name === 'reminder')!.skipped, 1)
  assert.throws(() => restorePlan({ data: { user: [{ id: 1 }] } }, current, { reminders: new Set(), accounts: new Set() }), /another ZenMoney user/)
  assert.throws(() => restorePlan([], current, { reminders: new Set(), accounts: new Set() }), /Not a QaraMoney JSON export/)
})
