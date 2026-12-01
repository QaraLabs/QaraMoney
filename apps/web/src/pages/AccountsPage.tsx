// Accounts (home): grouped balances on the left, the month on the right (tiles, category donut, stale accounts,
// planned today). Maths in @qaramoney/domain (dashboard.ts); charts in components/charts.
import {
  addInterval,
  aggregateFlows,
  categoryBreakdown,
  comparablePrevious,
  cumulative,
  daysBetween,
  debtsByPayee,
  formatMoney,
  localDate,
  monthPeriod,
  monthStats,
  NO_CATEGORY,
  monthTotals,
  runway,
  percentChange,
  periodOf,
  rankGroups,
  shiftPeriod,
  shownAmount,
  spendingRatio,
  staleAccounts,
  summarizeAccounts,
  transactionKind,
  type AccountGroup,
  type Units,
} from '@qaramoney/domain'
import type { Account, ReminderMarker } from '@qaramoney/zenmoney-api'
import { useMemo, useState, type ReactNode } from 'react'
import { BarList } from '../components/charts/BarList.tsx'
import { seriesColor, SERIES_SLOTS } from '../components/charts/colors.ts'
import { Donut, type DonutSlice } from '../components/charts/Donut.tsx'
import { Sparkline } from '../components/charts/Sparkline.tsx'
import { useCollection, useList } from '../data/hooks.ts'
import { dateFormat, t, useT, type Key } from '../i18n/index.ts'
import { Link, navigate } from '../router.tsx'
import { AccountForm, typeLabel } from './AccountForm.tsx'
import './accounts.css'
import { OperationPanel } from './OperationPanel.tsx'

const groupTitle = (g: AccountGroup) => t(`acc.group.${g}` as Key)
const STALE_DAYS = 30
const MISSED_DAYS = 30

const monthTitle = dateFormat({ month: 'long', year: 'numeric', timeZone: 'UTC' })
const dayTitle = dateFormat({ day: 'numeric', month: 'short', timeZone: 'UTC' })
const day = (d: string) => dayTitle.format(new Date(`${d}T00:00:00Z`))

export function AccountsPage() {
  const accountList = useList('account')
  const accounts = useCollection('account')
  const transactions = useList('transaction')
  const markers = useList('reminderMarker')
  const tags = useCollection('tag')
  const merchants = useCollection('merchant')
  const instrumentsById = useCollection('instrument')
  const user = useList('user')[0]
  useT()
  const today = localDate()
  const startDay = user?.monthStartDay ?? 1

  // domain maths keys instruments by their numeric id
  const instruments = useMemo(() => new Map([...instrumentsById.values()].map(i => [i.id, i])), [instrumentsById])
  const currency = user?.currency
  const ready = currency !== undefined && instruments.has(currency)
  const code = (id: number | undefined) => (id === undefined ? undefined : instruments.get(id)?.shortTitle)
  const userCode = code(currency)
  const money = (u: Units, c = userCode) => formatMoney(u, c)

  const [showArchived, setShowArchived] = useState(false)
  const [editing, setEditing] = useState<Account | 'new' | null>(null)
  const [confirming, setConfirming] = useState<ReminderMarker | null>(null)
  const [month, setMonth] = useState(() => periodOf(today, startDay).month)
  const [hovered, setHovered] = useState<string | null>(null)

  const summary = useMemo(
    () => (ready ? summarizeAccounts({ accounts: accountList, transactions, instruments, currency }, { archived: showArchived }) : null),
    [ready, accountList, transactions, instruments, currency, showArchived],
  )
  const debts = useMemo(() => (ready ? debtsByPayee(transactions, accounts, instruments, currency) : []), [ready, transactions, accounts, instruments, currency])
  const archivedCount = accountList.filter(a => a.archive).length

  const period = monthPeriod(month, startDay)
  const current = periodOf(today, startDay)
  const isCurrent = period.month === current.month
  const stats = useMemo(() => {
    if (!ready) return null
    const input = { transactions, accounts, instruments, currency }
    const now = monthStats(input, period)
    const prev = monthStats(input, comparablePrevious(period, shiftPeriod(period, -1, startDay), today))
    // the running month ends today; later days are still empty
    const shown = isCurrent ? now.days.findIndex(d => d > today) : -1
    const cut = <T,>(xs: T[]) => (shown > 0 ? xs.slice(0, shown) : xs)
    return { now, prev, days: cut(now.days), dailyIncome: cut(now.dailyIncome), dailyOutcome: cut(now.dailyOutcome), categories: categoryBreakdown(now.byTag, tags) }
  }, [ready, transactions, accounts, instruments, currency, tags, month, startDay, today])

  // a category keeps the colour it has on the Analytics page: its rank over the last 12 months, not this month's
  const colorSlot = useMemo(() => {
    if (!ready) return new Map<string, number>()
    const last = monthPeriod(current.month, startDay)
    const months = Array.from({ length: 12 }, (_, i) => shiftPeriod(last, i - 11, startDay))
    const agg = aggregateFlows({ transactions, accounts, tags, merchants, instruments, currency }, { side: 'expense', groupBy: 'category', accounts: null, tags: null, transfers: false, debts: false }, months)
    return new Map(rankGroups(agg).map((g, i) => [g.key, i]))
  }, [ready, transactions, accounts, tags, merchants, instruments, currency, current.month, startDay])
  // runway: liquid money over the average expenses of the last 3 full periods
  const cover = useMemo(() => {
    if (!summary || !ready) return null
    const input = { transactions, accounts, instruments, currency }
    const now = periodOf(today, startDay)
    return runway(summary, [1, 2, 3].map(k => monthTotals(input, shiftPeriod(now, -k, startDay)).outcome))
  }, [summary, ready, transactions, accounts, instruments, currency, today, startDay])

  const stale = useMemo(() => staleAccounts(accountList, transactions, today, STALE_DAYS), [accountList, transactions, today])
  const planned = useMemo(() => {
    const from = addInterval(today, 'day', -MISSED_DAYS)
    return markers.filter(m => m.state === 'planned' && m.date <= today && m.date >= from).sort((a, b) => b.date.localeCompare(a.date))
  }, [markers, today])

  const toTransactions = (q: Record<string, string>) => navigate(`/transactions?${new URLSearchParams(q)}`)
  const periodQuery = { from: period.start, to: addInterval(period.end, 'day', -1) }

  if (!summary || !stats) return <section className="page">{accountList.length === 0 ? <p className="muted">{t('acc.none')}</p> : <p className="muted">{t('loading')}</p>}</section>

  const ratio = spendingRatio(stats.now.income, stats.now.outcome)
  const saved = stats.now.income - stats.now.outcome
  const savingsTotal = summary.groups.find(g => g.group === 'savings')?.total
  const slices: DonutSlice[] = stats.categories.slice(0, SERIES_SLOTS).map(c => ({
    key: `p:${c.id}`,
    label: c.id ? c.title : t('noCategory'),
    value: c.units,
    color: seriesColor(Math.min(colorSlot.get(c.id ? `t:${c.id}` : NO_CATEGORY) ?? SERIES_SLOTS, SERIES_SLOTS)),
    children: c.children.map(ch => ({ key: `c:${c.id}:${ch.id}`, label: ch.id ? ch.title : t('noCategory'), value: ch.units })),
  }))
  const rest = stats.categories.slice(SERIES_SLOTS)
  if (rest.length) slices.push({ key: 'p:other', label: t('other'), value: rest.reduce((s, c) => s + c.units, 0), color: seriesColor(SERIES_SLOTS) })
  const openCategory = (key: string) => {
    const id = key.split(':').pop()
    if (id && id !== 'null' && id !== 'other') toTransactions({ tag: id, kind: 'expense', ...periodQuery })
  }

  return (
    <section className="page dash">
      <aside className="dash-accounts" aria-label={t('nav.accounts')}>
        <header className="dash-total">
          <div>
            <div className="muted small">{t('balance')}</div>
            <div className="dash-big num">{money(summary.total)}</div>
          </div>
          <button className="button" onClick={() => setEditing('new')}>
            {t('acc.new')}
          </button>
        </header>
        {summary.groups.map(g => (
          <details key={g.group} open className="acc-group">
            <summary>
              <span>{groupTitle(g.group)}</span>
              <span className="num">{money(g.total)}</span>
            </summary>
            <ul>
              {g.rows.map(({ account: a, units, converted }) => (
                <li key={a.id} className={a.archive ? 'muted' : undefined}>
                  <button className="acc-row" onClick={() => navigate(`/accounts/${a.id}`)} title={t('acc.open')}>
                    <span className="acc-title">
                      {a.title}
                      <span className="muted small">
                        {[typeLabel(a.type), !a.inBalance && t('acc.notInTotal'), a.archive && t('acc.archived')].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                    <span className="num">
                      <span className={units < 0 ? 'bad' : undefined}>{money(units, code(a.instrument))}</span>
                      {a.instrument !== currency && <span className="muted small">≈ {money(converted)}</span>}
                    </span>
                  </button>
                  <button className="button link small acc-edit" onClick={() => setEditing(a)} aria-label={t('acc.editNamed', { title: a.title })}>
                    {t('edit')}
                  </button>
                </li>
              ))}
            </ul>
            {g.group === 'debts' && debts.length > 0 && (
              <ul className="acc-debts" aria-label={t('acc.debtsByPerson')}>
                {debts.map(d => (
                  <li key={d.payee}>
                    <Link to={`/transactions?${debtLink(d.payee, merchants.values())}`} title={t('acc.debtOps')}>
                      {d.payee}
                    </Link>
                    <span className="muted small">{t(d.units > 0 ? 'acc.owesMe' : 'acc.iOwe')}</span>
                    <span className={`num ${d.units > 0 ? 'ok' : 'bad'}`}>{money(Math.abs(d.units))}</span>
                  </li>
                ))}
              </ul>
            )}
          </details>
        ))}
        {archivedCount > 0 && (
          <label className="acc-archived small muted">
            <input type="checkbox" checked={showArchived} onChange={e => setShowArchived(e.target.checked)} /> {t('acc.showArchived', { count: archivedCount })}
          </label>
        )}
      </aside>

      <div className="dash-main">
        <div className="month-picker" role="group" aria-label={t('month')}>
          <button className="button icon" aria-label={t('month.prev')} onClick={() => setMonth(shiftPeriod(period, -1, startDay).month)}>
            ‹
          </button>
          <h1>{monthTitle.format(new Date(`${period.month}-01T00:00:00Z`))}</h1>
          <button className="button icon" aria-label={t('month.next')} disabled={isCurrent} onClick={() => setMonth(shiftPeriod(period, 1, startDay).month)}>
            ›
          </button>
          {startDay !== 1 && <span className="muted small">{`${day(period.start)} – ${day(addInterval(period.end, 'day', -1))}`}</span>}
        </div>

        <div className="tiles">
          <Tile title={t('income')} value={money(stats.now.income)} change={percentChange(stats.now.income, stats.prev.income)} good="up" compare={money(stats.prev.income)} isCurrent={isCurrent}>
            <Sparkline
              values={cumulative(stats.dailyIncome)}
              color="var(--ok)"
              label={t('acc.incomeByDay')}
              titles={stats.days.map((d, i) => `${day(d)}: +${money(stats.dailyIncome[i]!)}`)}
            />
          </Tile>
          <Tile title={t('expenses')} value={money(stats.now.outcome)} change={percentChange(stats.now.outcome, stats.prev.outcome)} good="down" compare={money(stats.prev.outcome)} isCurrent={isCurrent}>
            <Sparkline values={stats.dailyOutcome} color="var(--bad)" label={t('acc.expensesByDay')} titles={stats.days.map((d, i) => `${day(d)}: ${money(stats.dailyOutcome[i]!)}`)} />
          </Tile>
          <section className="tile" aria-label={t('acc.incomeVsSpending')}>
            <h2>{t('acc.incomeVsSpending')}</h2>
            <div className="tile-value">{ratio.percent === null ? '—' : `${ratio.percent}%`}</div>
            <div className={`small verdict ${ratio.verdict}`}>
              <span aria-hidden>{ratio.verdict === 'good' ? '●' : ratio.verdict === 'medium' ? '◐' : '▲'}</span> {t(`acc.verdict.${ratio.verdict}`)}
            </div>
            <BarList
              label={t('acc.incomeAndExpenses')}
              bars={[
                { label: t('income'), value: stats.now.income, display: money(stats.now.income), color: 'var(--ok)' },
                { label: t('expenses'), value: stats.now.outcome, display: money(stats.now.outcome), color: 'var(--bad)' },
              ]}
            />
          </section>
          <section className="tile" aria-label={t('acc.savings')}>
            <h2>{t('acc.savedThisMonth')}</h2>
            <div className={`tile-value ${saved < 0 ? 'bad' : ''}`}>{money(saved)}</div>
            <div className="muted small">
              {stats.now.income > 0 && t('acc.ofIncome', { percent: Math.round((saved / stats.now.income) * 100) })}
              {savingsTotal !== undefined && t('acc.onSavings', { amount: money(savingsTotal) })}
            </div>
            <Sparkline
              values={cumulative(stats.dailyIncome.map((v, i) => v - stats.dailyOutcome[i]!))}
              label={t('acc.netByDay')}
              titles={stats.days.map((d, i) => `${day(d)}: ${money(stats.dailyIncome[i]! - stats.dailyOutcome[i]!)}`)}
            />
          </section>
          <section className="tile" aria-label={t('acc.netWorth')}>
            <h2>{t('acc.netWorth')}</h2>
            <div className={`tile-value ${summary.total < 0 ? 'bad' : ''}`}>{money(summary.total)}</div>
            <div className="muted small">{t('acc.inTotal')}</div>
            <dl className="worth small">
              {summary.groups
                .filter(g => g.group !== 'accounts')
                .map(g => (
                  <div key={g.group}>
                    <dt>{groupTitle(g.group)}</dt>
                    <dd className={`num ${g.total < 0 ? 'bad' : ''}`}>{money(g.total)}</dd>
                  </div>
                ))}
              {cover && (
                <div title={t('acc.runwayHint', { amount: money(cover.liquid) })}>
                  <dt>{t('acc.runway')}</dt>
                  <dd className="num">{cover.months === null ? '—' : t('n.months', { count: cover.months })}</dd>
                </div>
              )}
            </dl>
          </section>
        </div>

        <section className="panel cats" aria-label={t('acc.byCategory')}>
          <h2>{t('acc.categories')}</h2>
          {slices.length === 0 ? (
            <p className="muted">{t('acc.noExpenses')}</p>
          ) : (
            <div className="cats-body">
              <Donut slices={slices} label={t('acc.byCategory')} active={hovered} onHover={setHovered} onSelect={openCategory} format={v => money(v)} />
              <ol className="cats-list">
                {slices.map(s => (
                  <li key={s.key} className={hovered && hovered !== s.key && !hovered.startsWith(`c:${s.key.slice(2)}:`) ? 'dim' : undefined}>
                    <button className="cat-row" onClick={() => openCategory(s.key)} onMouseEnter={() => setHovered(s.key)} onMouseLeave={() => setHovered(null)} onFocus={() => setHovered(s.key)} onBlur={() => setHovered(null)}>
                      <span className="swatch" style={{ background: s.color }} aria-hidden />
                      <span className="cat-title">{s.label}</span>
                      <span className="muted small num">{Math.round((s.value / stats.now.outcome) * 100)}%</span>
                      <span className="num">{money(s.value)}</span>
                    </button>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </section>

        <div className="dash-lists">
          <section className="panel" aria-label={t('acc.plannedToday')}>
            <h2>{t('acc.plannedToday')}</h2>
            {planned.length === 0 ? (
              <p className="muted">{t('acc.nothingPlanned')}</p>
            ) : (
              <ul className="plain">
                {planned.map(m => {
                  const kind = transactionKind(m, accounts)
                  const shown = shownAmount(m, kind, accounts)
                  const tag = m.tag?.[0] ? tags.get(m.tag[0])?.title : undefined
                  return (
                    <li key={m.id}>
                      <button className="list-row" onClick={() => setConfirming(m)} title={t('acc.confirmHint')}>
                        <span>
                          {m.date < today && <span className="tag missed">{t('acc.missed', { day: day(m.date) })}</span>}
                          {tag ?? m.payee ?? m.comment ?? t(`kind.${kind}`)}
                        </span>
                        <span className="num">{formatMoney(shown.units, code(shown.instrument))}</span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
          <section className="panel" aria-label={t('acc.stale', { count: STALE_DAYS })}>
            <h2>{t('acc.stale', { count: STALE_DAYS })}</h2>
            {stale.length === 0 ? (
              <p className="muted">{t('acc.allUsed')}</p>
            ) : (
              <ul className="plain">
                {stale.map(({ account: a, last }) => (
                  <li key={a.id}>
                    <button className="list-row" onClick={() => toTransactions({ account: a.id })}>
                      <span>{a.title}</span>
                      <span className="muted small">{last ? t('acc.lastUsed', { count: daysBetween(last, today), day: day(last) }) : t('acc.neverUsed')}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
      {editing && <AccountForm account={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      {confirming && <OperationPanel target={{ mode: 'confirm', marker: confirming }} onClose={() => setConfirming(null)} />}
    </section>
  )
}

function Tile(props: { title: string; value: string; change: number | null; good: 'up' | 'down'; compare: string; isCurrent: boolean; children: ReactNode }) {
  const { change } = props
  const better = change !== null && change !== 0 && (change > 0) === (props.good === 'up')
  return (
    <section className="tile" aria-label={props.title}>
      <h2>{props.title}</h2>
      <div className="tile-value">
        {props.value}
        {change !== null && (
          <span className={`change ${change === 0 ? '' : better ? 'ok' : 'bad'}`}>
            {change > 0 ? '▲' : change < 0 ? '▼' : ''} {Math.abs(change)}%
          </span>
        )}
      </div>
      <div className="muted small">
        {t('acc.vs', { amount: props.compare, when: t(props.isCurrent ? 'acc.sameDaysLastMonth' : 'acc.lastMonth') })}
      </div>
      {props.children}
    </section>
  )
}

/** Transactions filter for one debtor: the payee key, plus the merchant it was saved as (a typed name matching a merchant becomes that merchant). */
function debtLink(payee: string, merchants: Iterable<{ id: string; title: string }>): URLSearchParams {
  const q = new URLSearchParams({ kind: 'debt' })
  q.append('merchant', `p:${payee.toLowerCase()}`)
  for (const m of merchants) if (m.title.toLowerCase() === payee.toLowerCase()) q.append('merchant', m.id)
  return q
}
