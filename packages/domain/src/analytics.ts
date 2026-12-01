// Analytics maths: expenses or income by category (two levels) or place, per budget month, in the user currency;
// period-over-period deltas; a trend of the top groups; a squarified treemap layout. Amounts are integer units.
import type { Account, InstrumentId, IsoDate, Tag, Transaction } from '@qaramoney/zenmoney-api'
import { convertUnits, sumUnits, toUnits, type Units } from './money.ts'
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
  /** `showIncome` / `showOutcome` mark expense-only categories, whose income is a refund. */
  tags: ReadonlyMap<string, Pick<Tag, 'id' | 'title' | 'parent'> & Partial<Pick<Tag, 'showIncome' | 'showOutcome'>>>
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
  /** Per window month: refunds already netted out of `months` (expense side only). */
  refunds: Units[]
}

export interface FlowAggregate {
  /** Window months ('YYYY-MM'), oldest first. */
  months: string[]
  leaves: Map<string, FlowLeaf>
  totals: Units[]
  compareTotal: Units
  /** Per window month: refunds netted out of `totals`. */
  refunds: Units[]
}

export const NO_CATEGORY = 'none'
export const TRANSFERS = 'transfer'
export const DEBTS = 'debt'

/** Income in an expense-only category is a refund: it nets from that category's expenses instead of counting as income. */
export const isRefund = (tag: Partial<Pick<Tag, 'showIncome' | 'showOutcome'>> | undefined): boolean => !!tag && tag.showOutcome === true && tag.showIncome === false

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
  const agg: FlowAggregate = { months: months.map(p => p.month), leaves: new Map(), totals: new Array<Units>(n).fill(0), compareTotal: 0, refunds: new Array<Units>(n).fill(0) }

  for (const t of input.transactions) {
    if (t.deleted) continue
    const i = t.date >= from && t.date < to ? indexOf(t.date) : -1
    const inCompare = compare !== undefined && t.date >= compare.start && t.date < compare.end
    if (i < 0 && !inCompare) continue

    const kind = transactionKind(t, accounts)
    const tag = t.tag?.[0] ? tags.get(t.tag[0]) : undefined
    const refund = kind === 'income' && isRefund(tag)
    if (refund ? !expense : kind === 'transfer' ? !filter.transfers : kind === 'debt' ? !filter.debts : kind !== filter.side) continue
    // the leg on this side: outgoing money for expenses, incoming for income (and for refunds)
    const incoming = !expense || refund
    const account = incoming ? t.incomeAccount : t.outcomeAccount
    if (account === null || isDebt(account)) continue // a debt operation of the other direction
    if (filter.accounts && !filter.accounts.has(account)) continue
    const root = tag?.parent ? (tags.get(tag.parent) ?? tag) : tag
    if (filter.tags && !(tag && (filter.tags.has(tag.id) || filter.tags.has(root!.id)))) continue

    const amount = incoming ? toUnits(t.income) : toUnits(t.outcome)
    if (amount === 0) continue
    const converted = convertUnits(amount, rate(incoming ? t.incomeInstrument : t.outcomeInstrument), target)
    const units = refund ? -converted : converted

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
    if (!leaf) agg.leaves.set(key, (leaf = { key, title, parent, parentTitle, months: new Array<Units>(n).fill(0), counts: new Array<number>(n).fill(0), compare: 0, refunds: new Array<Units>(n).fill(0) }))
    if (i >= 0) {
      leaf.months[i]! += units
      leaf.counts[i]!++
      agg.totals[i]! += units
      if (refund) {
        leaf.refunds[i]! += converted
        agg.refunds[i]! += converted
      }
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
  /** Refunds already netted out of `units`. */
  refunds: Units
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
    if (!p) parents.set(leaf.parent, (p = { key: leaf.parent, title: leaf.parentTitle, units: 0, previous: 0, count: 0, refunds: 0, children: [] }))
    const count = leaf.counts[index] ?? 0
    const refunds = leaf.refunds[index] ?? 0
    p.units += units
    p.previous += previous
    p.count += count
    p.refunds += refunds
    p.children.push({ key: leaf.key, title: leaf.title, units, previous, count, refunds, children: [] })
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

export interface Circle {
  x: number
  y: number
  r: number
}

/**
 * Packed circles ("bubbles"): areas proportional to `values` (input order; values <= 0 get r 0), biggest in the
 * middle, then each next one at the free spot tangent to a placed circle that is closest to the centre (36 angles per
 * neighbour; fine for the few dozen groups a chart shows). Scaled and centred to fit `width` x `height`.
 */
export function packCircles(values: readonly number[], width: number, height: number): Circle[] {
  const out: Circle[] = values.map(() => ({ x: 0, y: 0, r: 0 }))
  const items = values.flatMap((v, i) => (v > 0 ? [{ i, r: Math.sqrt(v) }] : [])).sort((a, b) => b.r - a.r)
  if (items.length === 0 || width <= 0 || height <= 0) return out
  const aspect = width / height
  const placed: (Circle & { i: number })[] = []
  for (const { i, r } of items) {
    let best: Circle = { x: 0, y: 0, r }
    let bestD = Infinity
    for (const p of placed)
      for (let k = 0; k < 36; k++) {
        const a = (k / 36) * 2 * Math.PI
        const c = { x: p.x + (p.r + r) * Math.cos(a), y: p.y + (p.r + r) * Math.sin(a), r }
        const d = (c.x / aspect) ** 2 + c.y ** 2 // elliptic distance: spread along the longer side
        if (d < bestD && placed.every(q => Math.hypot(q.x - c.x, q.y - c.y) >= q.r + r - 1e-9)) [best, bestD] = [c, d]
      }
    placed.push({ ...best, i })
  }
  const minX = Math.min(...placed.map(c => c.x - c.r))
  const maxX = Math.max(...placed.map(c => c.x + c.r))
  const minY = Math.min(...placed.map(c => c.y - c.r))
  const maxY = Math.max(...placed.map(c => c.y + c.r))
  const s = Math.min(width / (maxX - minX), height / (maxY - minY))
  const dx = (width - (maxX - minX) * s) / 2 - minX * s
  const dy = (height - (maxY - minY) * s) / 2 - minY * s
  for (const c of placed) out[c.i] = { x: c.x * s + dx, y: c.y * s + dy, r: c.r * s }
  return out
}

export interface ReportInput extends Omit<AnalyticsInput, 'accounts' | 'tags'> {
  accounts: ReadonlyMap<string, Pick<Account, 'id' | 'type' | 'title' | 'instrument' | 'startBalance' | 'inBalance' | 'archive'>>
  tags: ReadonlyMap<string, Pick<Tag, 'id' | 'title' | 'parent'> & Partial<Pick<Tag, 'showIncome' | 'showOutcome' | 'required'>>>
}

const ALL: Omit<AnalyticsFilter, 'side' | 'groupBy'> = { accounts: null, tags: null, transfers: false, debts: false }

export interface MonthReport {
  months: string[]
  income: Units[]
  /** Net of refunds. */
  expense: Units[]
  /** (income - expense) / income in %, null without income. */
  savingsRate: (number | null)[]
  /** Expenses split by the category's `required` flag (null and no category count as required). */
  required: Units[]
  optional: Units[]
  /** In-balance, non-archived accounts at each period's end, at current rates (the API has no rate history). */
  netWorth: Units[]
}

/**
 * Per-period overview over contiguous `periods`. Net worth is rebuilt with the verified balance rule
 * (startBalance + live transactions before the period's end), so it agrees with today's account balances.
 */
export function monthReport(input: ReportInput, periods: readonly Period[]): MonthReport {
  const expense = aggregateFlows(input, { ...ALL, side: 'expense', groupBy: 'category' }, periods)
  const income = aggregateFlows(input, { ...ALL, side: 'income', groupBy: 'category' }, periods)
  const optional = periods.map((_, i) => {
    let sum = 0
    for (const leaf of expense.leaves.values()) if (leaf.key.startsWith('t:') && input.tags.get(leaf.key.slice(2))?.required === false) sum += leaf.months[i]!
    return sum
  })

  const rate = (id: InstrumentId) => {
    const r = input.instruments.get(id)?.rate
    if (r === undefined) throw new Error(`unknown instrument ${id}`)
    return r
  }
  const target = rate(input.currency)
  const ends = periods.map(p => p.end)
  // per account and period: the balance change before that period's end, in the account's own currency
  const counted = [...input.accounts.values()].filter(a => a.inBalance && !a.archive)
  const byAccount = new Map(counted.map(a => [a.id, new Array<Units>(ends.length).fill(0)]))
  for (const t of input.transactions) {
    if (t.deleted) continue
    const b = ends.findIndex(e => t.date < e)
    if (b < 0) continue
    const inc = t.incomeAccount ? byAccount.get(t.incomeAccount) : undefined
    const out = t.outcomeAccount ? byAccount.get(t.outcomeAccount) : undefined
    if (inc) inc[b]! += toUnits(t.income)
    if (out) out[b]! -= toUnits(t.outcome)
  }
  const netWorth = ends.map(() => 0)
  for (const a of counted) {
    let units = a.type === 'loan' || a.type === 'deposit' ? 0 : toUnits(a.startBalance)
    byAccount.get(a.id)!.forEach((delta, i) => {
      units += delta
      netWorth[i]! += convertUnits(units, rate(a.instrument), target)
    })
  }

  return {
    months: expense.months,
    income: income.totals,
    expense: expense.totals,
    savingsRate: income.totals.map((inc, i) => (inc > 0 ? Math.round(((inc - expense.totals[i]!) / inc) * 100) : null)),
    required: expense.totals.map((t, i) => t - optional[i]!),
    optional,
    netWorth,
  }
}

export interface YearReview {
  income: Units
  expense: Units
  months: string[]
  monthlyIncome: Units[]
  monthlyExpense: Units[]
  topCategories: { key: string; title: string; total: Units }[]
  topPlaces: { key: string; title: string; total: Units }[]
  biggest: { transaction: Transaction; units: Units } | null
}

/** A year over its periods (e.g. the 12 budget months): totals, top categories and places, the biggest expense. */
export function yearReview(input: AnalyticsInput, periods: readonly Period[], top = 5): YearReview {
  const byCategory = aggregateFlows(input, { ...ALL, side: 'expense', groupBy: 'category' }, periods)
  const byPlace = aggregateFlows(input, { ...ALL, side: 'expense', groupBy: 'place' }, periods)
  const income = aggregateFlows(input, { ...ALL, side: 'income', groupBy: 'category' }, periods)
  const pick = ({ key, title, total }: { key: string; title: string; total: Units }) => ({ key, title, total })
  const from = periods[0]?.start ?? ''
  const to = periods[periods.length - 1]?.end ?? ''
  const rate = (id: InstrumentId) => input.instruments.get(id)?.rate ?? 1
  const target = rate(input.currency)
  let biggest: YearReview['biggest'] = null
  for (const t of input.transactions) {
    if (t.deleted || t.date < from || t.date >= to || transactionKind(t, input.accounts) !== 'expense') continue
    const units = convertUnits(toUnits(t.outcome), rate(t.outcomeInstrument), target)
    if (!biggest || units > biggest.units) biggest = { transaction: t, units }
  }
  return {
    income: sumUnits(income.totals),
    expense: sumUnits(byCategory.totals),
    months: byCategory.months,
    monthlyIncome: income.totals,
    monthlyExpense: byCategory.totals,
    topCategories: rankGroups(byCategory).slice(0, top).map(pick),
    topPlaces: rankGroups(byPlace).filter(g => g.key !== NO_CATEGORY).slice(0, top).map(pick),
    biggest,
  }
}
