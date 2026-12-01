// Transactions: facts plus planned reminder markers, grouped by day. Renders in chunks ("Show more") instead of
// virtualising: ~3000 rows filter in a few ms; only the DOM is limited.
import {
  addInterval,
  combineToTransfer,
  convertUnits,
  formatMoney,
  groupByDay,
  localDate,
  matchesQuery,
  mergeDuplicates,
  parseAmount,
  searchText,
  shownAmount,
  summarize,
  transactionKind,
  withCategory,
  type CategoryMode,
  type Shown,
  type TransactionKind,
  type Units,
} from '@qaramoney/domain'
import type { DiffPayload, ReminderMarker, Transaction } from '@qaramoney/zenmoney-api'
import { useDeferredValue, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { useCollection, useList, useStore } from '../data/hooks.ts'
import { dateFormat, errorText, t, useT } from '../i18n/index.ts'
import { OperationPanel, tagTree, type PanelTarget } from './OperationPanel.tsx'

type State = 'fact' | 'planned' | 'missed'
type Tab = 'all' | 'new' | 'planned' | 'missed'

interface Row {
  id: string
  date: string
  order: number
  fact: Transaction | null
  marker: ReminderMarker | null
  state: State
  kind: TransactionKind
  shown: Shown
  /** Income minus expense in the user's currency, for the day total; 0 for deleted rows. */
  net: Units
  category: string
  account: string
  payee: string
  /** Merchant id, or `p:<payee lowercased>` when there is only a payee; '' = none. */
  place: string
  comment: string
  text: string
  accountIds: (string | null)[]
  /** Main tag and its parent, for the category filter. */
  tagIds: string[]
  deleted: boolean
  unviewed: boolean
}

interface Filters {
  account: string
  tag: string
  kind: string
  from: string
  to: string
  merchants: string[]
  min: string
  max: string
  deleted: boolean
  receipt: boolean
}

const KINDS: TransactionKind[] = ['expense', 'income', 'transfer', 'debt']
const PAGE = 300
/** "All" shows planned items this many days ahead and missed ones this many days back. */
const AHEAD_DAYS = 7
const MISSED_DAYS = 30
const NO_FILTERS: Filters = { account: '', tag: '', kind: '', from: '', to: '', merchants: [], min: '', max: '', deleted: false, receipt: false }

/**
 * Initial filters from the URL, e.g. /transactions?account=<id>&tag=<id>&kind=expense&from=2026-11-01&to=2026-11-30&q=<search>
 * &merchant=<merchant id | m:<id> | p:<payee>> (repeatable)&min=10&max=500&deleted=1&receipt=1
 */
function filtersFromUrl(): Filters {
  const q = new URLSearchParams(location.search)
  const s = (k: string) => q.get(k) ?? ''
  return {
    account: s('account'),
    tag: s('tag'),
    kind: s('kind'),
    from: s('from'),
    to: s('to'),
    merchants: q.getAll('merchant').map(m => m.replace(/^m:/, '')),
    min: s('min'),
    max: s('max'),
    deleted: q.has('deleted'),
    receipt: q.has('receipt'),
  }
}

export function TransactionsPage() {
  const store = useStore()
  const transactions = useList('transaction')
  const markers = useList('reminderMarker')
  const accounts = useCollection('account')
  const tags = useCollection('tag')
  const merchants = useCollection('merchant')
  const instruments = useCollection('instrument')
  const user = useList('user')[0]
  useT()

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
        kind === 'transfer' ? t('kind.transfer') : kind === 'debt' ? t(debtSide === op.outcomeAccount ? 'tx.lent' : 'tx.borrowed') : tag ? (parent ? `${parent.title} / ${tag.title}` : tag.title) : t('noCategory')
      const account = kind === 'transfer' ? `${title(op.outcomeAccount)} → ${title(op.incomeAccount)}` : title(kind === 'debt' ? debtSide : op.incomeAccount)
      const merchant = op.merchant ? merchants.get(op.merchant) : undefined
      const payee = op.payee ?? merchant?.title ?? ''
      const shown = shownAmount(op, kind, accounts)
      const deleted = fact?.deleted === true
      let net = 0
      if ((kind === 'income' || kind === 'expense') && target && !deleted) {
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
        place: merchant ? merchant.id : op.payee?.trim() ? `p:${op.payee.trim().toLowerCase()}` : '',
        comment: op.comment ?? '',
        text: searchText([category, account, payee, op.comment, t(`kind.${kind}`)], op),
        accountIds: [op.incomeAccount, op.outcomeAccount],
        tagIds: [tag?.id, parent?.id].filter(x => x !== undefined),
        deleted,
        unviewed: fact?.viewed === false && !deleted,
      })
    }
    for (const x of transactions) add(x, x, null, 'fact', x.created)
    for (const m of markers) if (m.state === 'planned') add(m, null, m, m.date < today ? 'missed' : 'planned', m.changed)
    return out.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.order - a.order))
  }, [transactions, markers, accounts, tags, merchants, instruments, user, today])

  const [tab, setTab] = useState<Tab>('all')
  const [query, setQuery] = useState(() => new URLSearchParams(location.search).get('q') ?? '')
  const [filters, setFilters] = useState(filtersFromUrl)
  const [limit, setLimit] = useState(PAGE)
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const anchor = useRef<string | null>(null)
  const [panel, setPanel] = useState<PanelTarget | null>(null)
  const [showSummary, setShowSummary] = useState(false)
  const [filtersOpen, setFiltersOpen] = useState(false) // phones only: the filters are a full-screen sheet
  const search = useRef<HTMLInputElement>(null)
  const q = useDeferredValue(query)

  const ahead = addInterval(today, 'day', AHEAD_DAYS)
  const missedFrom = addInterval(today, 'day', -MISSED_DAYS)
  const counts = useMemo(() => ({ missed: rows.filter(r => r.state === 'missed').length, new: rows.filter(r => r.unviewed).length }), [rows])
  const visible = useMemo(() => {
    const f = filters
    const min = parseAmount(f.min)
    const max = parseAmount(f.max)
    const places = new Set(f.merchants)
    return rows.filter(
      r =>
        (tab === 'all' ? r.state === 'fact' || (r.date <= ahead && r.date >= missedFrom) : tab === 'new' ? r.unviewed : r.state === tab) &&
        (f.deleted || !r.deleted) &&
        (!f.receipt || !!r.fact?.qrCode) &&
        (!f.account || r.accountIds.includes(f.account)) &&
        (!f.tag || r.tagIds.includes(f.tag)) &&
        (!f.kind || r.kind === f.kind) &&
        (!f.from || r.date >= f.from) &&
        (!f.to || r.date <= f.to) &&
        (!places.size || places.has(r.place)) &&
        (min === null || Math.abs(r.shown.units) >= min) &&
        (max === null || Math.abs(r.shown.units) <= max) &&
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

  // rows that can be checked, in screen order (for shift-click ranges and "select all")
  const selectable = useMemo(() => groups.shown.flatMap(g => g.items).filter(r => r.fact && !r.deleted), [groups])
  // only rows on screen: a selection hidden by a later filter or search is never acted on
  const chosen = useMemo(() => selectable.flatMap(r => (selected.has(r.id) ? [r.fact!] : [])), [selectable, selected])

  function check(id: string, e: MouseEvent) {
    const on = !selected.has(id)
    const ids = selectable.map(r => r.id)
    const from = anchor.current ? ids.indexOf(anchor.current) : -1
    const to = ids.indexOf(id)
    const range = e.shiftKey && from >= 0 ? ids.slice(Math.min(from, to), Math.max(from, to) + 1) : [id]
    setSelected(s => {
      const next = new Set(s)
      for (const r of range) on ? next.add(r) : next.delete(r)
      return next
    })
    anchor.current = id
  }

  const [error, setError] = useState<string | null>(null)
  async function save(changes: DiffPayload | null, clear = false) {
    if (!changes) return
    setError(null)
    try {
      await store.save(changes)
      if (clear) setSelected(new Set())
    } catch (e) {
      setError(errorText(e))
    }
  }
  const attempt = (build: () => DiffPayload | null, clear = false) => {
    try {
      void save(build(), clear)
    } catch (e) {
      setError(errorText(e))
    }
  }

  const deleteSelected = () =>
    attempt(() => (chosen.length && confirm(t('tx.deleteConfirm', { ops: t('n.operations', { count: chosen.length }) })) ? { transaction: chosen.map(x => ({ ...x, deleted: true })) } : null), true)
  const markViewed = (list: readonly Transaction[]) => attempt(() => {
    const unseen = list.filter(x => x.viewed === false && !x.deleted)
    return unseen.length ? { transaction: unseen.map(x => ({ ...x, viewed: true })) } : null
  })
  const categorisable = () => {
    const list = chosen.filter(x => ['expense', 'income'].includes(transactionKind(x, accounts)))
    if (!list.length) throw new Error(t('tx.onlyFlows'))
    return list
  }
  const [categoryMode, setCategoryMode] = useState<CategoryMode>('replace')
  const setCategory = (tag: string) => tag && attempt(() => ({ transaction: categorisable().map(x => withCategory(x, tag, categoryMode)) }))
  const [merchantText, setMerchantText] = useState('')
  const setMerchant = () =>
    attempt(() => {
      const title = merchantText.trim()
      if (!title && !confirm(t('tx.clearPayee', { ops: t('n.operations', { count: chosen.length }) }))) return null
      const m = [...merchants.values()].find(x => x.title.toLowerCase() === title.toLowerCase())
      return { transaction: categorisable().map(x => ({ ...x, merchant: m?.id ?? null, payee: m?.title ?? (title || null) })) }
    })
  const merge = () => attempt(() => (confirm(t('tx.mergeConfirm')) ? { transaction: mergeDuplicates(chosen[0]!, chosen[1]!) } : null), true)
  const combine = () => attempt(() => ({ transaction: combineToTransfer(chosen[0]!, chosen[1]!, accounts) }), true)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      // a focused row checkbox or button still lets the list keys work
      if (e.metaKey || e.ctrlKey || e.altKey || el.closest('input:not([type=checkbox]), textarea, select, [contenteditable], dialog, details')) return
      if (e.key === '/') {
        e.preventDefault()
        search.current?.focus()
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selected.size) {
        e.preventDefault()
        deleteSelected()
      } else if (e.key === 'Escape' && selected.size) setSelected(new Set())
      else if (e.key.length === 1 && e.key !== ' ' && el === document.body) search.current?.focus() // type-to-search: the key lands in the box
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const accountOptions = useMemo(() => [...accounts.values()].filter(a => !a.archive).sort((a, b) => a.title.localeCompare(b.title)), [accounts])
  const tagOptions = useMemo(() => tagTree([...tags.values()].filter(x => !x.archive)), [tags])
  const placeOptions = useMemo(() => {
    const by = new Map<string, { title: string; n: number }>()
    for (const r of rows) if (r.place && !r.deleted) by.set(r.place, { title: by.get(r.place)?.title ?? r.payee, n: (by.get(r.place)?.n ?? 0) + 1 })
    return [...by].sort((a, b) => b[1].n - a[1].n)
  }, [rows])
  const hasFilters = JSON.stringify(filters) !== JSON.stringify(NO_FILTERS)
  const setFilter = (key: 'account' | 'tag' | 'kind' | 'from' | 'to' | 'min' | 'max') => (e: { target: { value: string } }) => setFilters(f => ({ ...f, [key]: e.target.value }))
  const allChecked = selectable.length > 0 && selectable.every(r => selected.has(r.id))

  return (
    <section className="page ops">
      <div className="ops-head">
        <div className="ops-title">
          <h1>{t('nav.transactions')}</h1>
          <button className="button primary" onClick={() => setPanel({ mode: 'create' })}>
            {t('shell.newOperation')}
          </button>
        </div>
        <div className="ops-toolbar">
          <input
            ref={search}
            type="search"
            className="ops-search"
            placeholder={t('tx.search')}
            aria-label={t('tx.searchLabel')}
            value={query}
            onChange={e => setQuery(e.target.value)}
          />
          <div className="segmented tabs" role="tablist" aria-label={t('tx.show')}>
            {(['all', 'new', 'planned', 'missed'] as const).map(k => (
              <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
                {t(`tx.${k}`)}
                {k === 'new' && counts.new ? ` ${counts.new}` : k === 'missed' && counts.missed ? ` ${counts.missed}` : ''}
              </button>
            ))}
          </div>
          {tab === 'new' && counts.new > 0 && (
            <button className="button" onClick={() => markViewed(transactions)}>
              {t('tx.markAllViewed')}
            </button>
          )}
          <button className="button" aria-pressed={showSummary} onClick={() => setShowSummary(s => !s)}>
            {t('tx.summary')}
          </button>
          <button className="button mobile-only" aria-expanded={filtersOpen} onClick={() => setFiltersOpen(true)}>
            {t('tx.filters')}
            {hasFilters ? ' •' : ''}
          </button>
        </div>
        <div className="ops-filters" data-open={filtersOpen || undefined}>
          <header className="sheet-head mobile-only">
            <h2>{t('tx.filters')}</h2>
            <button className="button primary" onClick={() => setFiltersOpen(false)}>
              {t('tx.showN', { count: visible.length })}
            </button>
          </header>
          <select aria-label={t('op.account')} value={filters.account} onChange={setFilter('account')}>
            <option value="">{t('acc.all')}</option>
            {accountOptions.map(a => (
              <option key={a.id} value={a.id}>
                {a.title}
              </option>
            ))}
          </select>
          <select aria-label={t('op.category')} value={filters.tag} onChange={setFilter('tag')}>
            <option value="">{t('tx.allCategories')}</option>
            {tagOptions.map(({ tag, child }) => (
              <option key={tag.id} value={tag.id}>
                {child ? ` ${tag.title}` : tag.title}
              </option>
            ))}
          </select>
          <select aria-label={t('op.type')} value={filters.kind} onChange={setFilter('kind')}>
            <option value="">{t('tx.allTypes')}</option>
            {KINDS.map(k => (
              <option key={k} value={k}>
                {t(`kind.${k}`)}
              </option>
            ))}
          </select>
          <MultiPick label={t('set.merchants')} all={t('tx.allMerchants')} findLabel={t('tx.findMerchants')} options={placeOptions} value={filters.merchants} onChange={merchants => setFilters(f => ({ ...f, merchants }))} />
          <input type="date" aria-label={t('from')} value={filters.from} onChange={setFilter('from')} />
          <input type="date" aria-label={t('to')} value={filters.to} onChange={setFilter('to')} />
          <input className="ops-amount" inputMode="decimal" placeholder={t('tx.min')} aria-label={t('tx.amountFrom')} value={filters.min} onChange={setFilter('min')} />
          <input className="ops-amount" inputMode="decimal" placeholder={t('tx.max')} aria-label={t('tx.amountTo')} value={filters.max} onChange={setFilter('max')} />
          <label className="ops-check">
            <input type="checkbox" checked={filters.receipt} onChange={e => setFilters(f => ({ ...f, receipt: e.target.checked }))} /> {t('tx.withReceipt')}
          </label>
          <label className="ops-check">
            <input type="checkbox" checked={filters.deleted} onChange={e => setFilters(f => ({ ...f, deleted: e.target.checked }))} /> {t('tx.showDeleted')}
          </label>
          {hasFilters && (
            <button className="button link" onClick={() => setFilters(NO_FILTERS)}>
              {t('tx.reset')}
            </button>
          )}
        </div>
        {selected.size > 0 && (
          <div className="ops-bulk" role="toolbar" aria-label={t('tx.selectedOps')}>
            <strong>{t('tx.selected', { count: selected.size })}</strong>
            <div className="segmented" role="radiogroup" aria-label={t('tx.categoryMode')}>
              {(['replace', 'add'] as const).map(m => (
                <button key={m} role="radio" aria-checked={categoryMode === m} onClick={() => setCategoryMode(m)}>
                  {t(m === 'add' ? 'tx.add' : 'tx.replace')}
                </button>
              ))}
            </div>
            <select aria-label={t('tx.setCategory')} value="" onChange={e => setCategory(e.target.value)}>
              <option value="">{t(categoryMode === 'add' ? 'tx.addCategoryPick' : 'tx.setCategoryPick')}</option>
              {tagOptions.map(({ tag, child }) => (
                <option key={tag.id} value={tag.id}>
                  {child ? ` ${tag.title}` : tag.title}
                </option>
              ))}
            </select>
            <span className="ops-merchant">
              <input list="ops-merchants" placeholder={t('tx.merchant')} aria-label={t('tx.merchant')} value={merchantText} onChange={e => setMerchantText(e.target.value)} />
              <button className="button" onClick={setMerchant}>
                {t('tx.set')}
              </button>
            </span>
            <button className="button" onClick={() => markViewed(chosen)}>
              {t('tx.markViewed')}
            </button>
            {chosen.length === 2 && (
              <>
                <button className="button" onClick={merge} title={t('tx.mergeHint')}>
                  {t('tx.merge')}
                </button>
                <button className="button" onClick={combine} title={t('tx.transferHint')}>
                  {t('tx.makeTransfer')}
                </button>
              </>
            )}
            <button className="button danger" onClick={deleteSelected}>
              {t('delete')}
            </button>
            <button className="button link" onClick={() => setSelected(new Set())}>
              {t('tx.clear')}
            </button>
            <datalist id="ops-merchants">
              {[...new Set([...merchants.values()].map(m => m.title))].sort().map(m => (
                <option key={m} value={m} />
              ))}
            </datalist>
          </div>
        )}
        {error && (
          <p className="bad small" role="alert">
            {error}
          </p>
        )}
        {showSummary && <Summary rows={selected.size ? rows.filter(r => selected.has(r.id) && !r.deleted) : visible.filter(r => !r.deleted && r.state === "fact")} of={t(selected.size ? 'tx.ofSelected' : 'tx.ofShown')} currency={currency} />}
        <div className="op-line op-columns">
          <input type="checkbox" aria-label={t('tx.selectAll')} checked={allChecked} onChange={() => setSelected(allChecked ? new Set() : new Set(selectable.map(r => r.id)))} />
          <span className="op-cells" aria-hidden>
            <span>{t('op.category')}</span>
            <span className="col-account">{t('op.account')}</span>
            <span>{t('op.payee')}</span>
            <span className="col-comment">{t('op.comment')}</span>
            <span className="num">{t('tx.amount')}</span>
          </span>
        </div>
      </div>

      {groups.shown.length === 0 ? (
        <p className="muted ops-empty">
          {t(rows.length === 0 ? 'tx.noOps' : tab === 'missed' ? 'tx.noMissed' : tab === 'new' ? 'tx.nothingNew' : 'nothingFound')}
        </p>
      ) : (
        groups.shown.map(g => (
          <div key={g.date} className="op-day">
            <div className="op-day-head">
              <span>{dayLabel(g.date, today)}</span>
              {g.items.some(r => r.kind === 'income' || r.kind === 'expense') && <Amount units={g.items.reduce((s, r) => s + r.net, 0)} code={currency} />}
            </div>
            <ul>
              {g.items.map(r => (
                <li key={r.id} className={`op-line ${r.state}${r.unviewed ? ' new' : ''}${r.deleted ? ' deleted' : ''}`}>
                  {r.fact && !r.deleted ? <input type="checkbox" aria-label={t('tx.select')} checked={selected.has(r.id)} readOnly onClick={e => check(r.id, e)} /> : <span />}
                  <button
                    className="op-cells"
                    onClick={() => setPanel(r.deleted ? { mode: 'create', copy: r.fact! } : r.fact ? { mode: 'edit', transaction: r.fact } : { mode: 'confirm', marker: r.marker! })}
                    title={t(r.deleted ? 'tx.deletedHint' : r.fact ? 'edit' : 'tx.plannedHint')}
                  >
                    <span className="op-category">
                      {r.state !== 'fact' && <span className={`tag ${r.state}`}>{t(r.state === 'missed' ? 'tx.missedTag' : 'tx.plannedTag')}</span>}
                      {r.unviewed && <span className="tag planned">{t('tx.newTag')}</span>}
                      {r.deleted && <span className="tag missed">{t('tx.deletedTag')}</span>}
                      {r.kind === 'debt' && <span className="tag debt">{t('kind.debt')}</span>}
                      {r.category}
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
          {t('tx.showMore')}
        </button>
      )}
      {panel && <OperationPanel target={panel} onClose={() => setPanel(null)} />}
    </section>
  )
}

/** Totals of the selection or the filtered list by category, in the user's currency (income and expenses only). */
function Summary({ rows, of, currency }: { rows: Row[]; of: string; currency: string | undefined }) {
  const flows = rows.filter(r => r.kind === 'income' || r.kind === 'expense')
  const lines = summarize(flows.map(r => ({ key: r.category, units: r.net })))
  const income = flows.reduce((s, r) => s + Math.max(0, r.net), 0)
  const expense = flows.reduce((s, r) => s + Math.min(0, r.net), 0)
  const other = rows.length - flows.length
  return (
    <div className="ops-summary">
      <p className="small">
        <strong>{rows.length}</strong> {of} · {t('tx.sumIncome')} <Amount units={income} code={currency} /> · {t('tx.sumExpenses')} <Amount units={expense} code={currency} /> · {t('tx.sumNet')} <Amount units={income + expense} code={currency} />
        {other > 0 && <span className="muted">{t('tx.notInTotals', { count: other })}</span>}
      </p>
      {lines.length > 0 && (
        <table className="table">
          <thead>
            <tr>
              <th>{t('op.category')}</th>
              <th className="num">{t('tx.count')}</th>
              <th className="num">{t('tx.total')}</th>
              <th className="num">{t('tx.average')}</th>
            </tr>
          </thead>
          <tbody>
            {lines.map(l => (
              <tr key={l.key}>
                <td>{l.key}</td>
                <td className="num">{l.count}</td>
                <td className="num">
                  <Amount units={l.total} code={currency} />
                </td>
                <td className="num">
                  <Amount units={l.average} code={currency} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}

/** Dropdown of checkboxes with a search box. */
function MultiPick({ label, all, findLabel, options, value, onChange }: { label: string; all: string; findLabel: string; options: [string, { title: string; n: number }][]; value: string[]; onChange: (v: string[]) => void }) {
  const [find, setFind] = useState('')
  const chosen = new Set(value)
  const shown = options.filter(([id, o]) => chosen.has(id) || o.title.toLowerCase().includes(find.toLowerCase())).slice(0, 200)
  return (
    <details className="multi">
      <summary>{value.length ? `${label}: ${value.length}` : all}</summary>
      <div className="multi-pop">
        <input type="search" placeholder={t('tx.find')} aria-label={findLabel} value={find} onChange={e => setFind(e.target.value)} />
        {shown.map(([id, o]) => (
          <label key={id} className="ops-check">
            <input type="checkbox" checked={chosen.has(id)} onChange={() => onChange(chosen.has(id) ? value.filter(v => v !== id) : [...value, id])} /> {o.title}
            <span className="muted small">{o.n}</span>
          </label>
        ))}
        {value.length > 0 && (
          <button className="button link" onClick={() => onChange([])}>
            {t('tx.clear')}
          </button>
        )}
      </div>
    </details>
  )
}

function Amount({ units, code, neutral }: { units: Units; code: string | undefined; neutral?: boolean }) {
  const cls = neutral || units === 0 ? '' : units > 0 ? 'ok' : 'bad'
  return <span className={cls}>{(units > 0 && !neutral ? '+' : '') + formatMoney(units, code)}</span>
}

const dayFormat = dateFormat({ weekday: 'short', day: 'numeric', month: 'long', timeZone: 'UTC' })
const dayFormatYear = dateFormat({ weekday: 'short', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

function dayLabel(date: string, today: string): string {
  const d = new Date(`${date}T00:00:00Z`)
  const text = (date.slice(0, 4) === today.slice(0, 4) ? dayFormat : dayFormatYear).format(d)
  const rel = date === today ? t('op.today') : date === addInterval(today, 'day', -1) ? t('op.yesterday') : date === addInterval(today, 'day', 1) ? t('tx.tomorrow') : ''
  return rel ? `${text} · ${rel}` : text
}
