// Settings editors: category tree, relinking operations before a hard delete, and the CSV export.
import type { Instrument, IsoDate, Merchant, Tag, TagId, Transaction } from '@qaramoney/zenmoney-api'
import { toDecimalString, toUnits } from './money.ts'
import { localDate } from './period.ts'

/** ZenMoney stores colours as an unsigned int (seen without an alpha byte); CSS hex for display and <input type=color>. */
export const tagHex = (color: number | null | undefined): string | null => (color == null ? null : `#${(color & 0xffffff).toString(16).padStart(6, '0')}`)
export const hexToColor = (hex: string): number => parseInt(hex.slice(1), 16)

/** Parents by title, each followed by its children. A tag whose parent is missing is shown at the top level. */
export function tagTree<T extends Pick<Tag, 'id' | 'title' | 'parent'>>(tags: Iterable<T>): { tag: T; depth: 0 | 1 }[] {
  const all = [...tags].sort((a, b) => a.title.localeCompare(b.title))
  const ids = new Set(all.map(t => t.id))
  const top = all.filter(t => !t.parent || !ids.has(t.parent))
  return top.flatMap(p => [{ tag: p, depth: 0 as const }, ...all.filter(c => c.parent === p.id && c !== p).map(tag => ({ tag, depth: 1 as const }))])
}

type Tagged = { tag: TagId[] | null }
interface Linked<A, B, C> {
  transaction: Iterable<A & Pick<Transaction, 'deleted'>>
  reminder: Iterable<B>
  reminderMarker: Iterable<C & { state: string }>
}
const live = <A, B, C>(rows: Linked<A, B, C>) => ({
  transaction: [...rows.transaction].filter(r => !r.deleted),
  reminder: [...rows.reminder],
  reminderMarker: [...rows.reminderMarker].filter(r => r.state !== 'deleted'),
})

/**
 * Whole rows to save so that every live operation tagged `from` uses `to` instead (null = drop the tag).
 * Needed before deleting a tag: ZenMoney strips a deleted tag from operations, and deleting a parent deletes its children too.
 */
export function relinkTag<A extends Tagged, B extends Tagged, C extends Tagged>(rows: Linked<A, B, C>, from: TagId, to: TagId | null) {
  const swap = <T extends Tagged>(r: T): T => {
    const tag = [...new Set(r.tag!.map(x => (x === from ? to : x)).filter((x): x is string => x !== null))]
    return { ...r, tag: tag.length ? tag : null }
  }
  const pick = <R extends Tagged>(list: R[]) => list.filter(r => r.tag?.includes(from)).map(swap)
  const l = live(rows)
  return { transaction: pick(l.transaction), reminder: pick(l.reminder), reminderMarker: pick(l.reminderMarker) }
}

type WithMerchant = { merchant: string | null; payee: string | null }

/**
 * Whole rows to save so that live operations of merchant `from` point at `to`. The payee follows only when it was
 * the old merchant title (or empty), so bank payee strings and debt counterparties typed by hand are kept.
 * Used for rename (to = the renamed merchant) and merge (to = the merchant that stays).
 */
export function relinkMerchant<A extends WithMerchant, B extends WithMerchant, C extends WithMerchant>(rows: Linked<A, B, C>, from: Pick<Merchant, 'id' | 'title'>, to: Pick<Merchant, 'id' | 'title'>) {
  const old = from.title.trim().toLowerCase()
  const swap = <T extends WithMerchant>(r: T): T => ({ ...r, merchant: to.id, payee: !r.payee || r.payee.trim().toLowerCase() === old ? to.title : r.payee })
  // a rename keeps the id, so only rows whose payee changes need saving
  const pick = <R extends WithMerchant>(list: R[]) =>
    list.filter(r => r.merchant === from.id).map(r => [r, swap(r)] as const).filter(([a, b]) => a.payee !== b.payee || a.merchant !== b.merchant).map(([, b]) => b)
  const l = live(rows)
  return { transaction: pick(l.transaction), reminder: pick(l.reminder), reminderMarker: pick(l.reminderMarker) }
}

export interface CsvContext {
  accounts: ReadonlyMap<string, { title: string }>
  tags: ReadonlyMap<string, Pick<Tag, 'title' | 'parent'>>
  merchants: ReadonlyMap<string, Pick<Merchant, 'title'>>
  instruments: ReadonlyMap<string, Pick<Instrument, 'shortTitle'>>
}

export const CSV_COLUMNS = [
  'date', 'categoryName', 'payee', 'comment', 'outcomeAccountName', 'outcome', 'outcomeCurrencyShortTitle',
  'incomeAccountName', 'income', 'incomeCurrencyShortTitle', 'createdDate', 'changedDate',
] as const

/** A spreadsheet must not run a cell as a formula (CSV injection), and `;`, quotes and newlines need quoting. */
function cell(value: string, text = true): string {
  const v = text && /^[\t\r]|^\s*[=+\-@]/.test(value) ? `'${value}` : value
  return /[;"\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v
}

/** Local date and time, like ZenMoney's export. */
const iso = (unix: number) => {
  const d = new Date(unix * 1000)
  return `${localDate(d)} ${d.toTimeString().slice(0, 8)}`
}

/**
 * Live transactions with `from <= date <= to`, oldest first, in ZenMoney's own export layout: `;`-separated,
 * BOM for Excel, exact decimal amounts with a dot. A leg with a zero amount (the unused side of an expense or income) is left blank.
 */
export function transactionsCsv(transactions: Iterable<Transaction>, ctx: CsvContext, from: IsoDate, to: IsoDate): string {
  const title = (id: string) => {
    const t = ctx.tags.get(id)
    const parent = t?.parent ? ctx.tags.get(t.parent) : undefined
    return t ? (parent ? `${parent.title} / ${t.title}` : t.title) : ''
  }
  const rows = [...transactions]
    .filter(t => !t.deleted && t.date >= from && t.date <= to)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.created - b.created))
    .map(t => {
      const leg = (account: string | null, amount: number, instrument: number) =>
        amount === 0 ? ['', '', ''] : [cell((account ? ctx.accounts.get(account)?.title : undefined) ?? ''), toDecimalString(toUnits(amount)), cell(ctx.instruments.get(String(instrument))?.shortTitle ?? '')]
      const payee = t.payee ?? (t.merchant ? ctx.merchants.get(t.merchant)?.title : undefined) ?? ''
      return [t.date, cell((t.tag ?? []).map(title).join(', ')), cell(payee), cell(t.comment ?? ''), ...leg(t.outcomeAccount, t.outcome, t.outcomeInstrument), ...leg(t.incomeAccount, t.income, t.incomeInstrument), iso(t.created), iso(t.changed)].join(';')
    })
  return `﻿${[CSV_COLUMNS.join(';'), ...rows].join('\r\n')}\r\n`
}

/**
 * Our category icons: plain emoji keyed by ZenMoney `tag.icon` ids seen on real accounts, so a picked icon also shows
 * in ZenMoney's own apps. Only these ids are ever written.
 */
export const CATEGORY_ICONS: { id: string; emoji: string; label: string }[] = [
  { id: '1001_bunch_ingredients', emoji: '🥕', label: 'Groceries' },
  { id: '1002_diningroom', emoji: '🍽️', label: 'Eating out' },
  { id: '2002_dancing', emoji: '🎉', label: 'Fun' },
  { id: '2008_books', emoji: '📚', label: 'Education' },
  { id: '3001_bus2', emoji: '🚌', label: 'Transport' },
  { id: '3002_cars', emoji: '🚗', label: 'Car' },
  { id: '4001_airport', emoji: '✈️', label: 'Travel' },
  { id: '5001_coat', emoji: '🧥', label: 'Shopping' },
  { id: '5010_spa', emoji: '💆', label: 'Self-care' },
  { id: '5401_exterior', emoji: '🏠', label: 'Housing' },
  { id: '5501_armchair', emoji: '🛋️', label: 'Home' },
  { id: '5502_retro_tv', emoji: '📺', label: 'Subscriptions' },
  { id: '6001_children', emoji: '🧸', label: 'Children' },
  { id: '6504_heart', emoji: '❤️', label: 'Health' },
  { id: '7001_gift', emoji: '🎁', label: 'Gifts' },
  { id: '8001_question', emoji: '❔', label: 'Other' },
  { id: '9003_banknotes', emoji: '💵', label: 'Salary' },
  { id: '9007_tax', emoji: '🧾', label: 'Fees and taxes' },
]
const ICON_BY_ID = new Map(CATEGORY_ICONS.map(i => [i.id, i.emoji]))
// other ZenMoney ids ("<n>_<name>") by a word in their name
const ICON_WORDS: [RegExp, string][] = [
  [/money|cash|coin|wallet|salary|bank/, '💰'],
  [/car|fuel|gas|parking/, '🚗'],
  [/bus|metro|train|taxi|transport/, '🚌'],
  [/plane|air|travel|hotel/, '✈️'],
  [/food|ingredient|grocer|fruit|vegetable/, '🥕'],
  [/cafe|coffee|dining|restaurant|pizza|burger/, '🍽️'],
  [/home|house|exterior|rent|sofa|armchair/, '🏠'],
  [/heart|health|medic|pill|doctor|tooth/, '❤️'],
  [/child|baby|toy|kid/, '🧸'],
  [/gift|present/, '🎁'],
  [/book|school|educat/, '📚'],
  [/phone|internet|tv|subscri/, '📺'],
  [/sport|gym|fitness|ball/, '⚽'],
  [/pet|dog|cat\b|paw/, '🐾'],
  [/cloth|coat|shirt|shoe|shop/, '🧥'],
  [/tax|fee|commission/, '🧾'],
]

/** Emoji for a ZenMoney `tag.icon` id, or null when there is no sensible match. */
export function tagIcon(icon: string | null | undefined): string | null {
  if (!icon) return null
  const known = ICON_BY_ID.get(icon)
  if (known) return known
  const name = icon.replace(/^\d+_/, '').toLowerCase()
  return ICON_WORDS.find(([re]) => re.test(name))?.[1] ?? null
}

/** Entities a JSON restore may write: the user's own records from our export. Reference data (instrument, country, company) and `user` are never pushed. */
export const RESTORABLE = ['account', 'tag', 'merchant', 'budget', 'reminder', 'reminderMarker', 'transaction'] as const
export type Restorable = (typeof RESTORABLE)[number]

export interface RestoreEntityPlan {
  name: Restorable
  /** Rows to push: missing in the store, or different from it (ignoring `changed`). */
  added: Record<string, unknown>[]
  changed: Record<string, unknown>[]
  unchanged: number
  /** Rows not restored: they would delete or mark deleted something live, or they are another client's service rows. */
  skipped: number
}

type Rows = Record<string, readonly Record<string, unknown>[] | undefined>
const keyOf = (name: string, r: Record<string, unknown>) => (name === 'budget' ? `${r.tag ?? 'null'}#${r.date}` : String(r.id))
// `account.balance` moves with every operation (seen on the test account), so an old backup must never overwrite it
const DERIVED: Partial<Record<Restorable, string[]>> = { account: ['balance'] }
const strip = (name: Restorable, r: Record<string, unknown>) => {
  const out: Record<string, unknown> = { ...r, changed: 0 }
  for (const k of DERIVED[name] ?? []) delete out[k]
  return out
}
const same = (name: Restorable, a: Record<string, unknown>, b: Record<string, unknown>) => JSON.stringify(strip(name, a)) === JSON.stringify(strip(name, b))
const keepDerived = (name: Restorable, row: Record<string, unknown>, live: Record<string, unknown>) => {
  const out = { ...row }
  for (const k of DERIVED[name] ?? []) out[k] = live[k]
  return out
}

/**
 * Compares an exported snapshot (`{ serverTimestamp, data }` from Export → JSON) with the store. Never deletes:
 * no tombstones are produced, and an exported `deleted: true` or `state: 'deleted'` row is skipped when the live copy is not.
 * Throws when the file is not our export or belongs to another ZenMoney user.
 */
export function restorePlan(file: unknown, current: Rows, skip: { reminders: ReadonlySet<string>; accounts: ReadonlySet<string> }): RestoreEntityPlan[] {
  const data = (file as { data?: unknown } | null)?.data
  if (typeof data !== 'object' || data === null || Array.isArray(data)) throw new Error('Not a QaraMoney JSON export: no "data" object.')
  const exported = data as Rows
  const userId = (current.user?.[0] as { id?: unknown } | undefined)?.id
  const fileUser = (exported.user?.[0] as { id?: unknown } | undefined)?.id
  if (userId === undefined) throw new Error('No ZenMoney user loaded yet; sync first.')
  if (fileUser !== userId) throw new Error('This export belongs to another ZenMoney user.')

  return RESTORABLE.map(name => {
    const rows = exported[name]
    const plan: RestoreEntityPlan = { name, added: [], changed: [], unchanged: 0, skipped: 0 }
    if (rows !== undefined && !Array.isArray(rows)) throw new Error(`"${name}" is not a list.`)
    const live = new Map((current[name] ?? []).map(r => [keyOf(name, r), r]))
    for (const row of rows ?? []) {
      if (typeof row !== 'object' || row === null) throw new Error(`"${name}" has a row that is not an object.`)
      const old = live.get(keyOf(name, row))
      const gone = (r: Record<string, unknown>) => r.deleted === true || r.state === 'deleted'
      const service = (name === 'reminder' && skip.reminders.has(String(row.id))) || (name === 'reminderMarker' && skip.reminders.has(String(row.reminder))) || (name === 'account' && skip.accounts.has(String(row.id)))
      if (service || (row.user !== undefined && row.user !== userId) || (gone(row) && !(old && gone(old)))) plan.skipped++
      // shortcut: a re-created account keeps the backup's balance (consistent with its restored operations); not checked live
      else if (!old) plan.added.push(row)
      else if (same(name, old, row)) plan.unchanged++
      // existing account settings stay as they are; a processed marker going back to planned would count its payment twice
      else if (name === 'account' || (name === 'reminderMarker' && old.state === 'processed')) plan.skipped++
      else plan.changed.push(keepDerived(name, row, old))
    }
    return plan
  })
}
