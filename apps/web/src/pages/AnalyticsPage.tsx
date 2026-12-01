// Analytics: expenses or income of a month or a date range by category (two levels) or place, as a donut, a 12-month
// trend, tiles or bubbles; total vs the previous period, top risers and fallers, a ranked list. Refunds (income in an
// expense-only category) net from their category. Overview and year-in-review reports are in AnalyticsReports.tsx.
// Maths in @qaramoney/domain (analytics.ts).
import {
  addInterval,
  aggregateFlows,
  comparablePrevious,
  daysBetween,
  flowBreakdown,
  flowMovers,
  formatMoney,
  localDate,
  monthPeriod,
  percentChange,
  periodOf,
  rankGroups,
  shiftPeriod,
  type AnalyticsFilter,
  type FlowAggregate,
  type FlowGroup,
  type FlowSide,
  type GroupBy,
  type Units,
} from '@qaramoney/domain'
import { useEffect, useMemo, useRef, useState } from 'react'
import { seriesColor, SERIES_SLOTS } from '../components/charts/colors.ts'
import { Bubbles } from '../components/charts/Bubbles.tsx'
import { Columns } from '../components/charts/Columns.tsx'
import { Donut, type DonutSlice } from '../components/charts/Donut.tsx'
import { Treemap } from '../components/charts/Treemap.tsx'
import { useCollection, useList } from '../data/hooks.ts'
import { dateFormat, t, useT } from '../i18n/index.ts'
import { navigate } from '../router.tsx'
import { flowTitle, OverviewReport, YearReport } from './AnalyticsReports.tsx'
import { useDisplayCurrency } from './settings/displayCurrency.ts'
import './accounts.css'
import './analytics.css'

type View = 'donut' | 'trend' | 'tiles' | 'bubbles'
type Report = 'breakdown' | 'overview' | 'year'
/** 'month' = the month picker; the rest are date ranges. */
type Preset = 'month' | '3m' | '12m' | 'year' | 'custom'
type Range = { start: string; end: string }
type Scope = Pick<AnalyticsFilter, 'accounts' | 'tags' | 'transfers' | 'debts'>
const WINDOW = 12
const OTHER = 'other'
const SAME = 5 // |change| in % still called "about the same"
const BUBBLES = 30 // the rest are too small to see

const monthLong = dateFormat({ month: 'long', year: 'numeric', timeZone: 'UTC' })
const monthAbbr = dateFormat({ month: 'short', timeZone: 'UTC' })
// chart axes fit three letters: 'Feb', 'Фев' (Russian short months are longer, e.g. 'февр.')
const monthShort = { format: (d: Date) => monthAbbr.format(d).replace('.', '').slice(0, 3) }
const dayShort = dateFormat({ day: 'numeric', month: 'short', timeZone: 'UTC' })
const dayLongFormat = dateFormat({ day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const asDate = (month: string) => new Date(`${month}-01T00:00:00Z`)
const day = (d: string) => dayShort.format(new Date(`${d}T00:00:00Z`))
const dayLong = (d: string) => dayLongFormat.format(new Date(`${d}T00:00:00Z`))

function localised(agg: FlowAggregate): FlowAggregate {
  for (const leaf of agg.leaves.values()) Object.assign(leaf, { title: flowTitle(leaf.key, leaf.title), parentTitle: flowTitle(leaf.parent, leaf.parentTitle) })
  return agg
}

/** null = all; toggling one of `all` returns null again once everything is checked. */
function toggleIn(set: ReadonlySet<string> | null, all: readonly string[], id: string): ReadonlySet<string> | null {
  const next = new Set(set ?? all)
  if (!next.delete(id)) next.add(id)
  return all.every(x => next.has(x)) ? null : next
}

export function AnalyticsPage() {
  const transactions = useList('transaction')
  const accounts = useCollection('account')
  const accountList = useList('account')
  const tags = useCollection('tag')
  const tagList = useList('tag')
  const merchants = useCollection('merchant')
  const instrumentsById = useCollection('instrument')
  const user = useList('user')[0]
  useT()
  const today = localDate()
  const startDay = user?.monthStartDay ?? 1

  const instruments = useMemo(() => new Map([...instrumentsById.values()].map(i => [i.id, i])), [instrumentsById])
  const currency = useDisplayCurrency(user?.currency, id => instruments.has(id))
  const ready = currency !== undefined && instruments.has(currency)
  const userCode = currency === undefined ? undefined : instruments.get(currency)?.shortTitle
  const money = (u: Units) => formatMoney(u, userCode)

  const current = periodOf(today, startDay)
  const [report, setReport] = useState<Report>('breakdown')
  const [preset, setPreset] = useState<Preset>('month')
  const [custom, setCustom] = useState(() => ({ from: current.start, to: today }))
  const [selected, setSelected] = useState(current.month)
  const [end, setEnd] = useState(current.month)
  const [side, setSide] = useState<FlowSide>('expense')
  const [groupBy, setGroupBy] = useState<GroupBy>('category')
  const [view, setView] = useState<View>('donut')
  const [scope, setScope] = useState<Scope>({ accounts: null, tags: null, transfers: false, debts: false })
  const [hovered, setHovered] = useState<string | null>(null)
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set())

  // a date range instead of a month; end exclusive
  const range = useMemo((): Range | null => {
    const now = monthPeriod(current.month, startDay)
    if (preset === 'month') return null
    if (preset === 'custom') return custom.from && custom.to && custom.from <= custom.to ? { start: custom.from, end: addInterval(custom.to, 'day', 1) } : null
    if (preset === 'year') return { start: `${today.slice(0, 4)}-01-01`, end: `${Number(today.slice(0, 4)) + 1}-01-01` }
    return { start: shiftPeriod(now, preset === '3m' ? -2 : -11, startDay).start, end: now.end }
  }, [preset, custom, current.month, startDay, today])
  // in range mode the trend window ends with the range (never past the running month)
  const rangeLast = range ? periodOf(addInterval(range.end, 'day', -1), startDay).month : null
  const windowEnd = rangeLast ? (rangeLast < current.month ? rangeLast : current.month) : end

  // WINDOW months ending at `windowEnd`, plus the one before so the first shown month has a comparison
  const months = useMemo(() => {
    const last = monthPeriod(windowEnd, startDay)
    return Array.from({ length: WINDOW + 1 }, (_, i) => shiftPeriod(last, i - WINDOW, startDay))
  }, [windowEnd, startDay])
  // the running month is compared with the same number of days of the previous one
  const compare = useMemo(() => {
    const now = monthPeriod(current.month, startDay)
    return comparablePrevious(now, shiftPeriod(now, -1, startDay), today)
  }, [current.month, startDay, today])
  const agg = useMemo(
    () => (ready ? localised(aggregateFlows({ transactions, accounts, tags, merchants, instruments, currency }, { side, groupBy, ...scope }, months, compare)) : null),
    [ready, transactions, accounts, tags, merchants, instruments, currency, side, groupBy, scope, months, compare],
  )

  // the range against the same number of days just before it
  const rangeAgg = useMemo(() => {
    if (!ready || !range) return null
    const before = { start: addInterval(range.start, 'day', -daysBetween(range.start, range.end)), end: range.start }
    return localised(aggregateFlows({ transactions, accounts, tags, merchants, instruments, currency }, { side, groupBy, ...scope }, [{ month: 'range', ...range }], before))
  }, [ready, range, transactions, accounts, tags, merchants, instruments, currency, side, groupBy, scope])

  const index = agg ? agg.months.indexOf(selected) : -1
  const running = selected === current.month
  const groups = useMemo(
    () => (rangeAgg ? flowBreakdown(rangeAgg, 0, 'compare') : agg && index > 0 ? flowBreakdown(agg, index, running ? 'compare' : index - 1) : []),
    [rangeAgg, agg, index, running],
  )
  // colours follow the rank over the shown window, so a category keeps its colour from month to month
  const ranking = useMemo(() => (agg ? rankGroups(agg, 1) : []), [agg])
  const slot = useMemo(() => new Map(ranking.map((g, i) => [g.key, i])), [ranking])
  const colorOf = (key: string) => seriesColor(Math.min(slot.get(key) ?? SERIES_SLOTS, SERIES_SLOTS))

  const filtersRef = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    const close = (e: PointerEvent) => {
      const el = filtersRef.current
      if (el?.open && !el.contains(e.target as Node)) el.open = false
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [])

  if (!agg || !ready || (!rangeAgg && index < 0)) return <section className="page">{<p className="muted">{t('loading')}</p>}</section>

  const reportTabs = <Segmented label={t('an.report')} value={report} onChange={setReport} options={[['breakdown', t('an.breakdown')], ['overview', t('an.overview')], ['year', t('an.yearInReview')]]} />
  if (report !== 'breakdown') {
    const input = { transactions, accounts, tags, merchants, instruments, currency }
    return (
      <section className="page an">
        <header className="an-head">
          <h1>{t('nav.analytics')}</h1>
          <div className="an-toolbar">{reportTabs}</div>
        </header>
        {report === 'overview' ? <OverviewReport input={input} current={current.month} startDay={startDay} money={money} /> : <YearReport input={input} today={today} startDay={startDay} money={money} />}
      </section>
    )
  }

  const period = range ?? monthPeriod(selected, startDay)
  const total = rangeAgg ? rangeAgg.totals[0]! : agg.totals[index]!
  const previousTotal = rangeAgg ? rangeAgg.compareTotal : running ? agg.compareTotal : agg.totals[index - 1]!
  const refunds = rangeAgg ? rangeAgg.refunds[0]! : agg.refunds[index]!
  const change = percentChange(total, previousTotal)
  const good = (delta: number) => (side === 'expense' ? delta < 0 : delta > 0)
  const shown = groups.filter(g => g.units > 0)
  const { grew, fell } = flowMovers(groups)
  const sideWord = t(side === 'expense' ? 'expenses' : 'income')
  const groupWord = t(groupBy === 'category' ? 'an.categories' : 'an.places').toLowerCase()

  const titles = new Map<string, string>()
  for (const g of groups) {
    titles.set(g.key, g.title)
    for (const c of g.children) titles.set(c.key, c.title)
  }
  function open(key: string) {
    if (key === OTHER) return
    const q: Record<string, string> = { from: period.start, to: addInterval(period.end, 'day', -1) }
    if (scope.accounts?.size === 1) q.account = [...scope.accounts][0]!
    const title = titles.get(key) ?? ''
    if (key.startsWith('t:')) Object.assign(q, { tag: key.slice(2), kind: side })
    else if (key.startsWith('m:')) {
      // a merchant opens by id; the title search stays as a fallback for lists without the merchant filter
      Object.assign(q, { merchant: key.slice(2), q: title })
      if (!scope.transfers && !scope.debts) q.kind = side
    }
    else if (key.startsWith('transfer')) {
      q.kind = 'transfer'
      const other = key.split(':')[1]
      if (other && other !== 'null' && !q.account) q.account = other
    } else if (key.startsWith('debt')) Object.assign(q, { kind: 'debt' }, key.includes(':') && title !== t('an.unknown') ? { q: title } : {})
    else {
      // places are matched by the text search (payee or merchant title); "none" has no filter of its own
      if (key !== 'none') q.q = title
      if (!scope.transfers && !scope.debts) q.kind = side
    }
    navigate(`/transactions?${new URLSearchParams(q)}`)
  }

  function go(delta: number) {
    const m = shiftPeriod(monthPeriod(selected, startDay), delta, startDay).month
    setSelected(m)
    if (m > end) setEnd(m)
    else if (m < agg!.months[1]!) setEnd(shiftPeriod(monthPeriod(end, startDay), -1, startDay).month)
  }

  // donut and tiles: the coloured groups, the rest folded into "Other"
  const slices: DonutSlice[] = []
  let rest = 0
  for (const g of shown) {
    if ((slot.get(g.key) ?? SERIES_SLOTS) >= SERIES_SLOTS) rest += g.units
    else
      slices.push({
        key: g.key,
        label: g.title,
        value: g.units,
        color: colorOf(g.key),
        children: g.children.filter(c => c.units > 0).map(c => ({ key: `c|${g.key}|${c.key}`, label: c.title, value: c.units })),
      })
  }
  if (rest > 0) slices.push({ key: OTHER, label: t('other'), value: rest, color: seriesColor(SERIES_SLOTS) })
  const select = (key: string) => open(key.startsWith('c|') ? key.split('|')[2]! : key)
  const hoverParent = hovered?.startsWith('c|') ? hovered.split('|')[1]! : hovered
  const hoveredGroup = slices.find(s => s.key === hoverParent)

  const windowIdx = agg.months.slice(1).map((_, i) => i + 1)
  const monthTitles = windowIdx.map(i => `${monthLong.format(asDate(agg.months[i]!))}: ${money(agg.totals[i]!)}`)
  const monthLabels = windowIdx.map(i => monthShort.format(asDate(agg.months[i]!)))
  // months before the first operation would drag the average down
  const active = windowIdx.filter(i => agg.totals[i] !== 0)
  const average = active.length ? Math.round(active.reduce((s, i) => s + agg.totals[i]!, 0) / active.length) : 0
  const trend = ranking.slice(0, SERIES_SLOTS).map(g => ({ key: g.key, label: g.title, color: colorOf(g.key), values: g.values }))
  const trendRest = ranking.slice(SERIES_SLOTS)
  if (trendRest.length) trend.push({ key: OTHER, label: t('other'), color: seriesColor(SERIES_SLOTS), values: windowIdx.map((_, j) => trendRest.reduce((s, g) => s + g.values[j]!, 0)) })
  const pickMonth = (j: number) => {
    setSelected(agg.months[j + 1]!)
    if (preset !== 'month') (setEnd(windowEnd), setPreset('month'))
  }
  function choosePeriod(value: string) {
    if (value === 'this' || value === 'last') {
      setSelected(value === 'this' ? current.month : shiftPeriod(current, -1, startDay).month)
      setEnd(current.month)
      setPreset('month')
    } else setPreset(value as Preset)
  }

  const accountOptions = accountList.filter(a => !a.archive && a.type !== 'debt').sort((a, b) => a.title.localeCompare(b.title))
  const tagOptions = tagList
    .filter(x => !x.parent && !x.archive && (side === 'expense' ? x.showOutcome !== false : x.showIncome !== false))
    .sort((a, b) => a.title.localeCompare(b.title))
  const filterCount = Number(scope.accounts !== null) + Number(scope.tags !== null) + Number(scope.transfers) + Number(scope.debts)

  return (
    <section className="page an">
      <header className="an-head">
        <h1>{t('nav.analytics')}</h1>
        <div className="an-toolbar">
          {reportTabs}
          <Segmented label={t('an.flow')} value={side} onChange={setSide} options={[['expense', t('expenses')], ['income', t('income')]]} />
          <Segmented label={t('an.groupBy')} value={groupBy} onChange={setGroupBy} options={[['category', t('an.categories')], ['place', t('an.places')]]} />
          <Segmented label={t('an.view')} value={view} onChange={setView} options={[['donut', t('an.donut')], ['trend', t('an.trend')], ['tiles', t('an.tiles')], ['bubbles', t('an.bubbles')]]} />
          <details className="an-filters" ref={filtersRef}>
            <summary className="button">{t('an.filters')}{filterCount > 0 && <span className="badge">{filterCount}</span>}</summary>
            <div className="an-filters-panel">
              <fieldset>
                <legend>{t('nav.accounts')}</legend>
                <Check label={t('acc.all')} checked={scope.accounts === null} onChange={() => setScope(s => ({ ...s, accounts: s.accounts === null ? new Set() : null }))} />
                {accountOptions.map(a => (
                  <Check
                    key={a.id}
                    label={a.title}
                    hint={a.inBalance ? undefined : t('acc.notInTotal')}
                    checked={scope.accounts === null || scope.accounts.has(a.id)}
                    onChange={() => setScope(s => ({ ...s, accounts: toggleIn(s.accounts, accountOptions.map(x => x.id), a.id) }))}
                  />
                ))}
              </fieldset>
              <fieldset>
                <legend>{t('an.categories')}</legend>
                <Check label={t('tx.allCategories')} checked={scope.tags === null} onChange={() => setScope(s => ({ ...s, tags: s.tags === null ? new Set() : null }))} />
                {tagOptions.map(tag => (
                  <Check
                    key={tag.id}
                    label={tag.title}
                    checked={scope.tags === null || scope.tags.has(tag.id)}
                    onChange={() => setScope(s => ({ ...s, tags: toggleIn(s.tags, tagOptions.map(x => x.id), tag.id) }))}
                  />
                ))}
              </fieldset>
              <fieldset>
                <legend>{t('an.alsoCount')}</legend>
                <Check label={t('an.transfers')} hint={t(side === 'expense' ? 'an.outgoing' : 'an.incoming')} checked={scope.transfers} onChange={() => setScope(s => ({ ...s, transfers: !s.transfers }))} />
                <Check label={t('an.debts')} hint={t(side === 'expense' ? 'an.lent' : 'an.borrowed')} checked={scope.debts} onChange={() => setScope(s => ({ ...s, debts: !s.debts }))} />
              </fieldset>
              {filterCount > 0 && (
                <button type="button" className="button link small" onClick={() => setScope({ accounts: null, tags: null, transfers: false, debts: false })}>
                  {t('an.resetFilters')}
                </button>
              )}
            </div>
          </details>
        </div>
      </header>

      <div className="an-period">
        <select aria-label={t('period')} value={preset} onChange={e => choosePeriod(e.target.value)}>
          <option value="month">{t('an.byMonth')}</option>
          <option value="this">{t('an.thisMonth')}</option>
          <option value="last">{t('an.lastMonth')}</option>
          <option value="3m">{t('an.last3')}</option>
          <option value="12m">{t('an.last12')}</option>
          <option value="year">{t('an.thisYear')}</option>
          <option value="custom">{t('an.custom')}</option>
        </select>
        {preset === 'month' ? (
          <div className="month-picker" role="group" aria-label={t('month')}>
            <button className="button icon" aria-label={t('month.prev')} onClick={() => go(-1)}>
              ‹
            </button>
            <h2>{monthLong.format(asDate(selected))}</h2>
            <button className="button icon" aria-label={t('month.next')} disabled={running} onClick={() => go(1)}>
              ›
            </button>
            {startDay !== 1 && <span className="muted small">{`${day(period.start)} – ${day(addInterval(period.end, 'day', -1))}`}</span>}
          </div>
        ) : (
          <>
            {preset === 'custom' && (
              <div className="an-range" role="group" aria-label={t('an.dateRange')}>
                <input type="date" aria-label={t('from')} value={custom.from} max={custom.to || undefined} onChange={e => setCustom(c => ({ ...c, from: e.target.value }))} />
                <span aria-hidden>–</span>
                <input type="date" aria-label={t('to')} value={custom.to} min={custom.from || undefined} onChange={e => setCustom(c => ({ ...c, to: e.target.value }))} />
              </div>
            )}
            {range ? <h2>{`${dayLong(range.start)} – ${dayLong(addInterval(range.end, 'day', -1))}`}</h2> : <span className="bad small">{t('an.badRange')}</span>}
          </>
        )}
      </div>

      <div className="an-body">
        <section className="panel an-chart" aria-label={t('an.chart', { side: sideWord })}>
          {view === 'trend' ? (
            <>
              <Columns series={trend} labels={monthLabels} titles={monthTitles} label={t('an.sideByMonth', { side: sideWord })} active={rangeAgg ? -1 : index - 1} onSelect={pickMonth} height={260} reference={{ value: average, label: t('an.average', { amount: money(average) }) }} />
              <ul className="an-legend">
                {trend.map(s => (
                  <li key={s.key}>
                    <span className="swatch" style={{ background: s.color }} aria-hidden /> {s.label}
                  </li>
                ))}
              </ul>
            </>
          ) : shown.length === 0 ? (
            <p className="muted an-empty">{t('an.noneInPeriod')}</p>
          ) : view === 'donut' ? (
            <div className="an-donut">
              <Donut slices={slices} label={t('an.sideBy', { side: sideWord, group: groupWord })} size={260} active={hovered} onHover={setHovered} onSelect={select} format={v => money(v)} />
              <div className="an-donut-center" aria-hidden>
                <span className="muted small">{hoveredGroup?.label ?? sideWord}</span>
                <strong className="num">{money(hoveredGroup?.value ?? total)}</strong>
                {hoveredGroup && <span className="muted small">{Math.round((hoveredGroup.value / total) * 100)}%</span>}
              </div>
            </div>
          ) : view === 'bubbles' ? (
            <Bubbles
              items={shown.slice(0, BUBBLES).map(g => ({ key: g.key, label: g.title, value: g.units, color: colorOf(g.key), detail: money(g.units) }))}
              label={t('an.sideBy', { side: sideWord, group: groupWord })}
              active={hovered}
              onHover={setHovered}
              onSelect={open}
            />
          ) : (
            <Treemap tiles={slices.map(s => ({ key: s.key, label: s.label, value: s.value, color: s.color, detail: money(s.value) }))} label={t('an.sideBy', { side: sideWord, group: groupWord })} active={hovered} onHover={setHovered} onSelect={open} />
          )}
          {view !== 'trend' && (
            <Columns
              compact
              series={[{ key: 'total', label: sideWord, color: 'var(--muted)', values: windowIdx.map(i => agg.totals[i]!) }]}
              labels={monthLabels}
              titles={monthTitles}
              label={t('an.pickMonth')}
              active={rangeAgg ? -1 : index - 1}
              onSelect={pickMonth}
              height={56}
            />
          )}
        </section>

        <div className="an-side">
          <div className="an-cards">
            <section className="tile" aria-label={t('an.total')}>
              <h2>{t('an.total')}</h2>
              <div className="tile-value num">{money(total)}</div>
              <div className={`small ${change === null || Math.abs(change) <= SAME ? 'muted' : good(total - previousTotal) ? 'ok' : 'bad'}`}>
                {change === null ? t('an.nothingToCompare') : Math.abs(change) <= SAME ? t('an.aboutSame') : t(change > 0 ? 'an.grewBy' : 'an.fellBy', { percent: Math.abs(change) })}
              </div>
              {previousTotal !== 0 && (
                <div className="muted small">
                  {t('an.vs', { amount: money(previousTotal), when: t(rangeAgg ? 'an.daysBefore' : running ? 'acc.sameDaysLastMonth' : 'acc.lastMonth') })}
                </div>
              )}
              {refunds > 0 && <div className="muted small">{t('an.refunds', { amount: money(refunds) })}</div>}
            </section>
            <Movers title={t('an.grew')} empty={t('an.nothingGrew')} items={grew} money={money} good={good} onOpen={open} />
            <Movers title={t('an.fell')} empty={t('an.nothingFell')} items={fell} money={money} good={good} onOpen={open} />
          </div>

          <section className="panel" aria-label={t('an.ranked', { side: sideWord })}>
            <h2>{t(groupBy === 'category' ? 'an.categories' : 'an.places')}</h2>
            {shown.length === 0 ? (
              <p className="muted">{t('an.nothingHere')}</p>
            ) : (
              <ol className="an-list">
                {shown.map(g => {
                  const isOpen = expanded.has(g.key)
                  return (
                    <li key={g.key} className={hoverParent && hoverParent !== g.key && slot.has(hoverParent) ? 'dim' : undefined}>
                      <div className="an-row" onMouseEnter={() => setHovered(g.key)} onMouseLeave={() => setHovered(null)}>
                        {g.children.length > 0 ? (
                          <button
                            type="button"
                            className="an-toggle"
                            aria-expanded={isOpen}
                            aria-label={t(isOpen ? 'an.hideKids' : 'an.showKids', { title: g.title })}
                            onClick={() => setExpanded(s => {
                              const next = new Set(s)
                              if (!next.delete(g.key)) next.add(g.key)
                              return next
                            })}
                          >
                            {isOpen ? '▾' : '▸'}
                          </button>
                        ) : (
                          <span />
                        )}
                        <Line group={g} color={colorOf(g.key)} total={total} money={money} good={good} onOpen={open} />
                      </div>
                      {isOpen && (
                        <ul className="an-children">
                          {g.children.map(c => (
                            <li key={c.key}>
                              <Line group={c} total={total} money={money} good={good} onOpen={open} />
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  )
                })}
              </ol>
            )}
          </section>
        </div>
      </div>
    </section>
  )
}

function Line({ group: g, color, total, money, good, onOpen }: { group: FlowGroup; color?: string; total: Units; money: (u: Units) => string; good: (d: number) => boolean; onOpen: (key: string) => void }) {
  const change = percentChange(g.units, g.previous)
  return (
    <button type="button" className="an-line" onClick={() => onOpen(g.key)} title={t('an.showOps')}>
      {color ? <span className="swatch" style={{ background: color }} aria-hidden /> : <span aria-hidden />}
      <span className="an-title">
        {g.title}
        <span className="muted small">
          {t('n.ops', { count: g.count })}
          {g.units > 0 && total > 0 && ` · ${Math.round((g.units / total) * 100)}%`}
          {g.refunds > 0 && t('an.lineRefunds', { amount: money(g.refunds) })}
        </span>
      </span>
      <span className={`small num ${change === null ? 'muted' : change === 0 ? 'muted' : good(g.units - g.previous) ? 'ok' : 'bad'}`}>
        {change === null ? (g.units > 0 ? t('an.new') : '') : change === 0 ? '0%' : `${change > 0 ? '▲' : '▼'} ${Math.abs(change)}%`}
      </span>
      <span className="num">{money(g.units)}</span>
    </button>
  )
}

function Movers({ title, empty, items, money, good, onOpen }: { title: string; empty: string; items: FlowGroup[]; money: (u: Units) => string; good: (d: number) => boolean; onOpen: (key: string) => void }) {
  return (
    <section className="tile" aria-label={title}>
      <h2>{title}</h2>
      {items.length === 0 ? (
        <p className="muted small">{empty}</p>
      ) : (
        <ul className="plain an-movers">
          {items.map(g => {
            const delta = g.units - g.previous
            return (
              <li key={g.key}>
                <button type="button" className="an-mover" onClick={() => onOpen(g.key)}>
                  <span className="an-title">{g.title}</span>
                  <span className={`num ${good(delta) ? 'ok' : 'bad'}`}>
                    {delta > 0 ? '+' : '−'}
                    {money(Math.abs(delta))}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

function Segmented<T extends string>({ label, value, onChange, options }: { label: string; value: T; onChange: (v: T) => void; options: [T, string][] }) {
  return (
    <div className="segmented tabs" role="radiogroup" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)}>
          {text}
        </button>
      ))}
    </div>
  )
}

function Check({ label, hint, checked, onChange }: { label: string; hint?: string | undefined; checked: boolean; onChange: () => void }) {
  return (
    <label className="an-check">
      <input type="checkbox" checked={checked} onChange={onChange} />
      <span>{label}</span>
      {hint && <span className="muted small">{hint}</span>}
    </label>
  )
}
