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
