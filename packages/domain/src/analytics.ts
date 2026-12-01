// Analytics maths: expenses or income by category (two levels) or place, per budget month, in the user currency;
// period-over-period deltas; a trend of the top groups; a squarified treemap layout. Amounts are integer units.
import type { Account, InstrumentId, IsoDate, Tag, Transaction } from '@qaramoney/zenmoney-api'
import { convertUnits, toUnits, type Units } from './money.ts'
import type { Period } from './period.ts'
import { transactionKind } from './transactions.ts'

export type FlowSide = 'expense' | 'income'
export type GroupBy = 'category' | 'place'

export interface AnalyticsFilter {
  side: FlowSide
  groupBy: GroupBy
  /** Accounts in scope; null = every account. */
  accounts: ReadonlySet<string> | null
  /** Categories in scope (a parent brings its children); null = all. A set filter also drops untagged transfers and debts. */
  tags: ReadonlySet<string> | null
  /** Count transfer legs of in-scope accounts: outgoing as expense, incoming as income. */
  transfers: boolean
  /** Count debt operations: lent as expense, borrowed or repaid to me as income. */
  debts: boolean
}

export interface AnalyticsInput {
  transactions: Iterable<Transaction>
  accounts: ReadonlyMap<string, Pick<Account, 'type' | 'title'>>
  tags: ReadonlyMap<string, Pick<Tag, 'id' | 'title' | 'parent'>>
  merchants: ReadonlyMap<string, { title: string }>
  instruments: ReadonlyMap<InstrumentId, { rate: number }>
  currency: InstrumentId
}

/** Smallest group: a category, a parent's own spending, a place, a transfer counterpart or a debt payee. */
export interface FlowLeaf {
  key: string
  title: string
  /** Parent group key; equal to `key` for one-level groups (places, a parent's own spending). */
  parent: string
  parentTitle: string
  /** Per window month. */
  months: Units[]
  counts: number[]
  /** The extra compare range (e.g. the same days of the previous month). */
  compare: Units
}

export interface FlowAggregate {
  /** Window months ('YYYY-MM'), oldest first. */
  months: string[]
  leaves: Map<string, FlowLeaf>
  totals: Units[]
  compareTotal: Units
}

export const NO_CATEGORY = 'none'
export const TRANSFERS = 'transfer'
export const DEBTS = 'debt'

/**
 * One pass over the transactions: every counted amount goes to its leaf and to the window month containing its date
 * (`months` must be contiguous periods), and also to `compare` when it falls in that range. Current rates (convertUnits).
 */
export function aggregateFlows(input: AnalyticsInput, filter: AnalyticsFilter, months: readonly Period[], compare?: Pick<Period, 'start' | 'end'>): FlowAggregate {
  const { accounts, tags, merchants, instruments } = input
  const rate = (id: InstrumentId) => {
    const r = instruments.get(id)?.rate
    if (r === undefined) throw new Error(`unknown instrument ${id}`)
    return r
  }
  const target = rate(input.currency)
  const n = months.length
  const from = months[0]?.start ?? ''
  const to = months[n - 1]?.end ?? ''
  const monthIndex = new Map<IsoDate, number>()
  const indexOf = (date: IsoDate) => {
    let i = monthIndex.get(date)
    if (i === undefined) monthIndex.set(date, (i = months.findIndex(p => date >= p.start && date < p.end)))
    return i
  }
  const isDebt = (id: string | null) => id !== null && accounts.get(id)?.type === 'debt'
  const expense = filter.side === 'expense'
  const agg: FlowAggregate = { months: months.map(p => p.month), leaves: new Map(), totals: new Array<Units>(n).fill(0), compareTotal: 0 }

  for (const t of input.transactions) {
    if (t.deleted) continue
    const i = t.date >= from && t.date < to ? indexOf(t.date) : -1
    const inCompare = compare !== undefined && t.date >= compare.start && t.date < compare.end
    if (i < 0 && !inCompare) continue

    const kind = transactionKind(t, accounts)
    if (kind === 'transfer' ? !filter.transfers : kind === 'debt' ? !filter.debts : kind !== filter.side) continue
    // the leg on this side: outgoing money for expenses, incoming for income
    const account = expense ? t.outcomeAccount : t.incomeAccount
    if (account === null || isDebt(account)) continue // a debt operation of the other direction
    if (filter.accounts && !filter.accounts.has(account)) continue
    const tag = t.tag?.[0] ? tags.get(t.tag[0]) : undefined
    const root = tag?.parent ? (tags.get(tag.parent) ?? tag) : tag
    if (filter.tags && !(tag && (filter.tags.has(tag.id) || filter.tags.has(root!.id)))) continue

    const amount = expense ? toUnits(t.outcome) : toUnits(t.income)
    if (amount === 0) continue
    const units = convertUnits(amount, rate(expense ? t.outcomeInstrument : t.incomeInstrument), target)

    let key: string, title: string, parent: string, parentTitle: string
    const place = t.merchant && merchants.get(t.merchant) ? (['m:' + t.merchant, merchants.get(t.merchant)!.title] as const) : t.payee?.trim() ? (['p:' + t.payee.trim().toLowerCase(), t.payee.trim()] as const) : null
    if (filter.groupBy === 'place' && place) [key, title, parent, parentTitle] = [place[0], place[1], place[0], place[1]]
    else if (filter.groupBy === 'place') [key, title, parent, parentTitle] = [NO_CATEGORY, 'No place', NO_CATEGORY, 'No place']
    else if (kind === 'transfer') {
      const other = expense ? t.incomeAccount : t.outcomeAccount
      ;[key, title, parent, parentTitle] = [`${TRANSFERS}:${other}`, (expense ? 'To ' : 'From ') + (accounts.get(other ?? '')?.title ?? '?'), TRANSFERS, 'Transfers']
    } else if (kind === 'debt') [key, title, parent, parentTitle] = [`${DEBTS}:${place?.[0] ?? ''}`, place?.[1] ?? 'Unknown', DEBTS, 'Debts']
    else if (tag) [key, title, parent, parentTitle] = [`t:${tag.id}`, tag.title, `t:${root!.id}`, root!.title]
    else [key, title, parent, parentTitle] = [NO_CATEGORY, 'No category', NO_CATEGORY, 'No category']

    let leaf = agg.leaves.get(key)
    if (!leaf) agg.leaves.set(key, (leaf = { key, title, parent, parentTitle, months: new Array<Units>(n).fill(0), counts: new Array<number>(n).fill(0), compare: 0 }))
    if (i >= 0) {
      leaf.months[i]! += units
      leaf.counts[i]!++
      agg.totals[i]! += units
    }
    if (inCompare) {
      leaf.compare += units
      agg.compareTotal += units
    }
  }
  return agg
}

export interface FlowGroup {
  key: string
  title: string
  units: Units
  previous: Units
  count: number
  /** Subgroups (empty for one-level groups); a parent's own spending is a child with the parent's key. */
  children: FlowGroup[]
}

/**
 * Groups of window month `index`, with `previous` from month `prev` (or the compare range), biggest first.
 * Groups that only had money in the previous period are kept with units 0, so they can show up as fallers.
 */
export function flowBreakdown(agg: FlowAggregate, index: number, prev: number | 'compare'): FlowGroup[] {
  const parents = new Map<string, FlowGroup>()
  for (const leaf of agg.leaves.values()) {
    const units = leaf.months[index] ?? 0
    const previous = prev === 'compare' ? leaf.compare : (leaf.months[prev] ?? 0)
    if (units === 0 && previous === 0) continue
    let p = parents.get(leaf.parent)
    if (!p) parents.set(leaf.parent, (p = { key: leaf.parent, title: leaf.parentTitle, units: 0, previous: 0, count: 0, children: [] }))
    const count = leaf.counts[index] ?? 0
    p.units += units
    p.previous += previous
    p.count += count
    p.children.push({ key: leaf.key, title: leaf.title, units, previous, count, children: [] })
  }
  const order = (a: FlowGroup, b: FlowGroup) => b.units - a.units || b.previous - a.previous || a.title.localeCompare(b.title)
  const out = [...parents.values()].sort(order)
  for (const p of out) {
    if (p.children.length === 1 && p.children[0]!.key === p.key) p.children = []
    else p.children.sort(order)
  }
  return out
}

/** Biggest growth and biggest fall vs the previous period, `limit` of each. */
export function flowMovers(groups: readonly FlowGroup[], limit = 3): { grew: FlowGroup[]; fell: FlowGroup[] } {
  const delta = (g: FlowGroup) => g.units - g.previous
  return {
    grew: groups.filter(g => delta(g) > 0).sort((a, b) => delta(b) - delta(a)).slice(0, limit),
    fell: groups.filter(g => delta(g) < 0).sort((a, b) => delta(a) - delta(b)).slice(0, limit),
  }
}

/** Parent groups ranked by their total over window months [from, to): the order for stable colours across months. */
export function rankGroups(agg: FlowAggregate, from = 0, to = agg.months.length): { key: string; title: string; values: Units[]; total: Units }[] {
  const parents = new Map<string, { key: string; title: string; values: Units[]; total: Units }>()
  for (const leaf of agg.leaves.values()) {
    let p = parents.get(leaf.parent)
    if (!p) parents.set(leaf.parent, (p = { key: leaf.parent, title: leaf.parentTitle, values: new Array<Units>(to - from).fill(0), total: 0 }))
    for (let i = from; i < to; i++) {
      p.values[i - from]! += leaf.months[i]!
      p.total += leaf.months[i]!
    }
  }
  return [...parents.values()].filter(p => p.total !== 0).sort((a, b) => b.total - a.total || a.title.localeCompare(b.title))
}

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

/**
 * Squarified treemap (Bruls, Huizing, van Wijk): rectangles tiling `width` x `height` with areas proportional to
 * `values`, in the input order; values <= 0 get an empty rect. Layout geometry, not money, so floats are fine.
 */
export function squarify(values: readonly number[], width: number, height: number): Rect[] {
  const out: Rect[] = values.map(() => ({ x: 0, y: 0, w: 0, h: 0 }))
  const total = values.reduce((s, v) => s + Math.max(0, v), 0)
  if (total <= 0 || width <= 0 || height <= 0) return out
  const scale = (width * height) / total
  const items = values.flatMap((v, i) => (v > 0 ? [{ i, a: v * scale }] : [])).sort((p, q) => q.a - p.a)
  let x = 0
  let y = 0
  let w = width
  let h = height
  const worst = (row: readonly { a: number }[], side: number) => {
    let s = 0
    let max = 0
    let min = Infinity
    for (const r of row) {
      s += r.a
      max = Math.max(max, r.a)
      min = Math.min(min, r.a)
    }
    return Math.max((side * side * max) / (s * s), (s * s) / (side * side * min))
  }
  const place = (row: readonly { i: number; a: number }[]) => {
    const s = row.reduce((t, r) => t + r.a, 0)
    if (w >= h) {
      // column along the left edge
      const cw = s / h
      let cy = y
      for (const r of row) {
        out[r.i] = { x, y: cy, w: cw, h: r.a / cw }
        cy += r.a / cw
      }
      x += cw
      w -= cw
    } else {
      // row along the top edge
      const rh = s / w
      let cx = x
      for (const r of row) {
        out[r.i] = { x: cx, y, w: r.a / rh, h: rh }
        cx += r.a / rh
      }
      y += rh
      h -= rh
    }
  }
  let row: { i: number; a: number }[] = []
  for (const item of items) {
    const side = Math.min(w, h)
    if (row.length === 0 || worst([...row, item], side) <= worst(row, side)) row.push(item)
    else {
      place(row)
      row = [item]
    }
  }
  if (row.length) place(row)
  return out
}
