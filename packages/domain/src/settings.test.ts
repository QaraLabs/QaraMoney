import assert from 'node:assert/strict'
import { test } from 'node:test'
import { diffFull as d, ids } from '@qaramoney/zenmoney-api/fixtures/diff-full'
import { hexToColor, relinkMerchant, relinkTag, tagHex, tagTree, transactionsCsv } from './index.ts'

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
