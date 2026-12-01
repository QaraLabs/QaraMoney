// Transactions: facts plus planned reminder markers, grouped by day. Renders in chunks ("Show more") instead of
// virtualising: ~3000 rows filter in a few ms; only the DOM is limited.
import {
  addInterval,
  convertUnits,
  formatMoney,
  groupByDay,
  localDate,
  matchesQuery,
  searchText,
  shownAmount,
  transactionKind,
  type Shown,
  type TransactionKind,
  type Units,
} from '@qaramoney/domain'
import type { ReminderMarker, Transaction } from '@qaramoney/zenmoney-api'
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { useCollection, useList, useStore } from '../data/hooks.ts'
import { OperationPanel, tagTree, type PanelTarget } from './OperationPanel.tsx'

type State = 'fact' | 'planned' | 'missed'
type Tab = 'all' | 'planned' | 'missed'

interface Row {
  id: string
  date: string
  order: number
  fact: Transaction | null
  marker: ReminderMarker | null
  state: State
  kind: TransactionKind
  shown: Shown
  /** Income minus expense in the user's currency, for the day total. */
  net: Units
  category: string
  account: string
  payee: string
  comment: string
  text: string
  accountIds: (string | null)[]
  /** Main tag and its parent, for the category filter. */
  tagIds: string[]
}

const KIND_LABEL: Record<TransactionKind, string> = { expense: 'Expense', income: 'Income', transfer: 'Transfer', debt: 'Debt' }
const PAGE = 300
/** "All" shows planned items this many days ahead and missed ones this many days back. */
const AHEAD_DAYS = 7
const MISSED_DAYS = 30

export function TransactionsPage() {
  const store = useStore()
  const transactions = useList('transaction')
  const markers = useList('reminderMarker')
  const accounts = useCollection('account')
  const tags = useCollection('tag')
  const merchants = useCollection('merchant')
  const instruments = useCollection('instrument')
  const user = useList('user')[0]

  const today = localDate()
  const currency = user ? instruments.get(String(user.currency))?.shortTitle : undefined
  const code = (id: number) => instruments.get(String(id))?.shortTitle

  const rows = useMemo(() => {
    const target = user ? instruments.get(String(user.currency))?.rate : undefined
    const title = (id: string | null) => (id ? (accounts.get(id)?.title ?? '?') : '?')
    const out: Row[] = []
    const add = (op: Transaction | ReminderMarker, fact: Transaction | null, marker: ReminderMarker | null, state: State, order: number) => {
      const kind = transactionKind(op, accounts)
      const tag = op.tag?.[0] ? tags.get(op.tag[0]) : undefined
      const parent = tag?.parent ? tags.get(tag.parent) : undefined
      const debtSide = accounts.get(op.incomeAccount ?? '')?.type === 'debt' ? op.outcomeAccount : op.incomeAccount
      const category =
        kind === 'transfer' ? 'Transfer' : kind === 'debt' ? (debtSide === op.outcomeAccount ? 'Debt: lent' : 'Debt: borrowed / repaid') : tag ? (parent ? `${parent.title} / ${tag.title}` : tag.title) : 'No category'
      const account = kind === 'transfer' ? `${title(op.outcomeAccount)} → ${title(op.incomeAccount)}` : title(kind === 'debt' ? debtSide : op.incomeAccount)
      const payee = op.payee ?? (op.merchant ? merchants.get(op.merchant)?.title : undefined) ?? ''
      const shown = shownAmount(op, kind, accounts)
      let net = 0
      if ((kind === 'income' || kind === 'expense') && target) {
        const rate = instruments.get(String(shown.instrument))?.rate
        if (rate) net = convertUnits(shown.units, rate, target)
      }
      out.push({
        id: op.id,
        date: op.date,
        order,
        fact,
        marker,
        state,
        kind,
        shown,
        net,
        category,
        account,
        payee,
        comment: op.comment ?? '',
        text: searchText([category, account, payee, op.comment, KIND_LABEL[kind]], op),
        accountIds: [op.incomeAccount, op.outcomeAccount],
        tagIds: [tag?.id, parent?.id].filter(t => t !== undefined),
      })
    }
    for (const t of transactions) if (!t.deleted) add(t, t, null, 'fact', t.created)
    for (const m of markers) if (m.state === 'planned') add(m, null, m, m.date < today ? 'missed' : 'planned', m.changed)
    return out.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.order - a.order))
  }, [transactions, markers, accounts, tags, merchants, instruments, user, today])

  const [tab, setTab] = useState<Tab>('all')
  const [query, setQuery] = useState(() => new URLSearchParams(location.search).get('q') ?? '')
  // initial filters from the URL, e.g. /transactions?account=<id>&tag=<id>&kind=expense&from=2026-11-01&to=2026-11-30 (&q=<search>)
  const [filters, setFilters] = useState(() => {
    const q = new URLSearchParams(location.search)
    return { account: q.get('account') ?? '', tag: q.get('tag') ?? '', kind: q.get('kind') ?? '', from: q.get('from') ?? '', to: q.get('to') ?? '' }
  })
  const [limit, setLimit] = useState(PAGE)
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const [panel, setPanel] = useState<PanelTarget | null>(null)
  const search = useRef<HTMLInputElement>(null)
  const q = useDeferredValue(query)

  const ahead = addInterval(today, 'day', AHEAD_DAYS)
  const missedFrom = addInterval(today, 'day', -MISSED_DAYS)
  const missedCount = useMemo(() => rows.filter(r => r.state === 'missed').length, [rows])
  const visible = useMemo(() => {
    const f = filters
    return rows.filter(
      r =>
        (tab === 'all' ? r.state === 'fact' || (r.date <= ahead && r.date >= missedFrom) : r.state === tab) &&
        (!f.account || r.accountIds.includes(f.account)) &&
        (!f.tag || r.tagIds.includes(f.tag)) &&
        (!f.kind || r.kind === f.kind) &&
        (!f.from || r.date >= f.from) &&
        (!f.to || r.date <= f.to) &&
        matchesQuery(r.text, q),
    )
  }, [rows, tab, filters, q, ahead, missedFrom])
  useEffect(() => setLimit(PAGE), [tab, filters, q])

  // whole days only, so a day total is never cut
  const groups = useMemo(() => {
    const all = groupByDay(visible)
    if (tab === 'planned') all.reverse() // nearest first
    let n = 0
    const shownGroups = []
    for (const g of all) {
      if (n >= limit) break
      shownGroups.push(g)
      n += g.items.length
    }
    return { shown: shownGroups, more: all.length > shownGroups.length }
  }, [visible, limit, tab])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (e.key !== '/' || e.metaKey || e.ctrlKey || el.closest('input, textarea, select, [contenteditable], dialog')) return
      e.preventDefault()
      search.current?.focus()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const setFilter = (key: keyof typeof filters) => (e: { target: { value: string } }) => setFilters(f => ({ ...f, [key]: e.target.value }))
  const toggle = (id: string) =>
    setSelected(s => {
      const next = new Set(s)
      if (!next.delete(id)) next.add(id)
      return next
    })
  const [error, setError] = useState<string | null>(null)
  async function deleteSelected() {
    const facts = rows.flatMap(r => (r.fact && selected.has(r.id) ? [r.fact] : []))
    if (!facts.length || !confirm(`Delete ${facts.length} operation(s)? They are marked deleted in ZenMoney.`)) return
    setError(null)
    try {
      await store.save({ transaction: facts.map(t => ({ ...t, deleted: true })) })
      setSelected(new Set())
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  const accountOptions = useMemo(() => [...accounts.values()].filter(a => !a.archive).sort((a, b) => a.title.localeCompare(b.title)), [accounts])
  const tagOptions = useMemo(() => tagTree([...tags.values()].filter(t => !t.archive)), [tags])
  const hasFilters = Object.values(filters).some(Boolean)

  return (
    <section className="page ops">
      <div className="ops-head">
        <div className="ops-title">
          <h1>Transactions</h1>
          <button className="button primary" onClick={() => setPanel({ mode: 'create' })}>
            New operation
          </button>
        </div>
        <div className="ops-toolbar">
          <input
            ref={search}
            type="search"
            className="ops-search"
            placeholder="Search  /"
            aria-label="Search operations (press /)"
            value={query}
            onChange={e => setQuery(e.target.value)}
          />
          <div className="segmented tabs" role="tablist" aria-label="Show">
            {(['all', 'planned', 'missed'] as const).map(t => (
              <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
                {t === 'all' ? 'All' : t === 'planned' ? 'Planned' : `Missed${missedCount ? ` ${missedCount}` : ''}`}
              </button>
            ))}
          </div>
          {selected.size > 0 && (
            <button className="button danger" onClick={deleteSelected}>
              Delete {selected.size}
            </button>
          )}
        </div>
        <div className="ops-filters">
          <select aria-label="Account" value={filters.account} onChange={setFilter('account')}>
            <option value="">All accounts</option>
            {accountOptions.map(a => (
              <option key={a.id} value={a.id}>
                {a.title}
              </option>
            ))}
          </select>
          <select aria-label="Category" value={filters.tag} onChange={setFilter('tag')}>
            <option value="">All categories</option>
            {tagOptions.map(({ tag, child }) => (
              <option key={tag.id} value={tag.id}>
                {child ? ` ${tag.title}` : tag.title}
              </option>
            ))}
          </select>
          <select aria-label="Type" value={filters.kind} onChange={setFilter('kind')}>
            <option value="">All types</option>
            {Object.entries(KIND_LABEL).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
          <input type="date" aria-label="From" value={filters.from} onChange={setFilter('from')} />
          <input type="date" aria-label="To" value={filters.to} onChange={setFilter('to')} />
          {hasFilters && (
            <button className="button link" onClick={() => setFilters({ account: '', tag: '', kind: '', from: '', to: '' })}>
              Reset
            </button>
          )}
        </div>
        {error && (
          <p className="bad small" role="alert">
            {error}
          </p>
        )}
        <div className="op-line op-columns" aria-hidden>
          <span />
          <span className="op-cells">
            <span>Category</span>
            <span className="col-account">Account</span>
            <span>Payee</span>
            <span className="col-comment">Comment</span>
            <span className="num">Amount</span>
          </span>
        </div>
      </div>

      {groups.shown.length === 0 ? (
        <p className="muted ops-empty">{rows.length === 0 ? 'No operations yet.' : tab === 'missed' ? 'No missed planned operations.' : 'Nothing found.'}</p>
      ) : (
        groups.shown.map(g => (
          <div key={g.date} className="op-day">
            <div className="op-day-head">
              <span>{dayLabel(g.date, today)}</span>
              {g.items.some(r => r.kind === 'income' || r.kind === 'expense') && <Amount units={g.items.reduce((s, r) => s + r.net, 0)} code={currency} />}
            </div>
            <ul>
              {g.items.map(r => (
                <li key={r.id} className={`op-line ${r.state}`}>
                  {r.fact ? <input type="checkbox" aria-label="Select" checked={selected.has(r.id)} onChange={() => toggle(r.id)} /> : <span />}
                  <button
                    className="op-cells"
                    onClick={() => setPanel(r.fact ? { mode: 'edit', transaction: r.fact } : { mode: 'confirm', marker: r.marker! })}
                    title={r.fact ? 'Edit' : 'Confirm: record it as done'}
                  >
                    <span className="op-category">
                      {r.state !== 'fact' && <span className={`tag ${r.state}`}>{r.state === 'missed' ? 'Missed' : 'Planned'}</span>}
                      {r.kind === 'debt' && <span className="tag debt">Debt</span>}
                      {r.kind === 'debt' ? r.category.replace('Debt: ', '') : r.category}
                    </span>
                    <span className="col-account muted">{r.account}</span>
                    <span>{r.payee}</span>
                    <span className="col-comment muted">{r.comment}</span>
                    <span className="num">
                      <Amount units={r.shown.units} code={code(r.shown.instrument)} neutral={r.kind === 'transfer' && !r.shown.also} />
                      {r.shown.also && (
                        <>
                          {r.kind === 'transfer' ? ' → ' : ' · '}
                          <Amount units={r.shown.also.units} code={code(r.shown.also.instrument)} />
                        </>
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))
      )}
      {groups.more && (
        <button className="button ops-more" onClick={() => setLimit(l => l + PAGE)}>
          Show more
        </button>
      )}
      {panel && <OperationPanel target={panel} onClose={() => setPanel(null)} />}
    </section>
  )
}

function Amount({ units, code, neutral }: { units: Units; code: string | undefined; neutral?: boolean }) {
  const cls = neutral || units === 0 ? '' : units > 0 ? 'ok' : 'bad'
  return <span className={cls}>{(units > 0 && !neutral ? '+' : '') + formatMoney(units, code)}</span>
}

const dayFormat = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'long', timeZone: 'UTC' })
const dayFormatYear = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

function dayLabel(date: string, today: string): string {
  const d = new Date(`${date}T00:00:00Z`)
  const text = (date.slice(0, 4) === today.slice(0, 4) ? dayFormat : dayFormatYear).format(d)
  const rel = date === today ? 'Today' : date === addInterval(today, 'day', -1) ? 'Yesterday' : date === addInterval(today, 'day', 1) ? 'Tomorrow' : ''
  return rel ? `${text} · ${rel}` : text
}
