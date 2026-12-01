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
import { Link, navigate } from '../router.tsx'
import { AccountForm, TYPE_LABEL } from './AccountForm.tsx'
import './accounts.css'
import { OperationPanel } from './OperationPanel.tsx'

const GROUP_TITLE: Record<AccountGroup, string> = { accounts: 'Cards and accounts', savings: 'Savings', debts: 'Debts', loans: 'Loans and deposits' }
const STALE_DAYS = 30
const MISSED_DAYS = 30
const VERDICT = { good: 'Healthy balance', medium: 'Spending most of income', high: 'Spending more than earned' } as const

const monthTitle = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' })
const dayTitle = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' })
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

  if (!summary || !stats) return <section className="page">{accountList.length === 0 ? <p className="muted">No accounts yet.</p> : <p className="muted">Loading…</p>}</section>

  const ratio = spendingRatio(stats.now.income, stats.now.outcome)
  const saved = stats.now.income - stats.now.outcome
  const savingsTotal = summary.groups.find(g => g.group === 'savings')?.total
  const slices: DonutSlice[] = stats.categories.slice(0, SERIES_SLOTS).map(c => ({
    key: `p:${c.id}`,
    label: c.title,
    value: c.units,
    color: seriesColor(Math.min(colorSlot.get(c.id ? `t:${c.id}` : NO_CATEGORY) ?? SERIES_SLOTS, SERIES_SLOTS)),
    children: c.children.map(ch => ({ key: `c:${c.id}:${ch.id}`, label: ch.title, value: ch.units })),
  }))
  const rest = stats.categories.slice(SERIES_SLOTS)
  if (rest.length) slices.push({ key: 'p:other', label: 'Other', value: rest.reduce((s, c) => s + c.units, 0), color: seriesColor(SERIES_SLOTS) })
  const openCategory = (key: string) => {
    const id = key.split(':').pop()
    if (id && id !== 'null' && id !== 'other') toTransactions({ tag: id, kind: 'expense', ...periodQuery })
  }

  return (
    <section className="page dash">
      <aside className="dash-accounts" aria-label="Accounts">
        <header className="dash-total">
          <div>
            <div className="muted small">Balance</div>
            <div className="dash-big num">{money(summary.total)}</div>
          </div>
          <button className="button" onClick={() => setEditing('new')}>
            New account
          </button>
        </header>
        {summary.groups.map(g => (
          <details key={g.group} open className="acc-group">
            <summary>
              <span>{GROUP_TITLE[g.group]}</span>
              <span className="num">{money(g.total)}</span>
            </summary>
            <ul>
              {g.rows.map(({ account: a, units, converted }) => (
                <li key={a.id} className={a.archive ? 'muted' : undefined}>
                  <button className="acc-row" onClick={() => navigate(`/accounts/${a.id}`)} title="Open the account">
                    <span className="acc-title">
                      {a.title}
                      <span className="muted small">
                        {[TYPE_LABEL[a.type] ?? a.type, !a.inBalance && 'not in total', a.archive && 'archived'].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                    <span className="num">
                      <span className={units < 0 ? 'bad' : undefined}>{money(units, code(a.instrument))}</span>
                      {a.instrument !== currency && <span className="muted small">≈ {money(converted)}</span>}
                    </span>
                  </button>
                  <button className="button link small acc-edit" onClick={() => setEditing(a)} aria-label={`Edit ${a.title}`}>
                    Edit
                  </button>
                </li>
              ))}
            </ul>
            {g.group === 'debts' && debts.length > 0 && (
              <ul className="acc-debts" aria-label="Debts by person">
                {debts.map(d => (
                  <li key={d.payee}>
                    <Link to={`/transactions?${debtLink(d.payee, merchants.values())}`} title="Show debt operations with this person">
                      {d.payee}
                    </Link>
                    <span className="muted small">{d.units > 0 ? 'owes me' : 'I owe'}</span>
                    <span className={`num ${d.units > 0 ? 'ok' : 'bad'}`}>{money(Math.abs(d.units))}</span>
                  </li>
                ))}
              </ul>
            )}
          </details>
        ))}
        {archivedCount > 0 && (
          <label className="acc-archived small muted">
            <input type="checkbox" checked={showArchived} onChange={e => setShowArchived(e.target.checked)} /> Show archived ({archivedCount})
          </label>
        )}
      </aside>

      <div className="dash-main">
        <div className="month-picker" role="group" aria-label="Month">
          <button className="button icon" aria-label="Previous month" onClick={() => setMonth(shiftPeriod(period, -1, startDay).month)}>
            ‹
          </button>
          <h1>{monthTitle.format(new Date(`${period.month}-01T00:00:00Z`))}</h1>
          <button className="button icon" aria-label="Next month" disabled={isCurrent} onClick={() => setMonth(shiftPeriod(period, 1, startDay).month)}>
            ›
          </button>
          {startDay !== 1 && <span className="muted small">{`${day(period.start)} – ${day(addInterval(period.end, 'day', -1))}`}</span>}
        </div>

        <div className="tiles">
          <Tile title="Income" value={money(stats.now.income)} change={percentChange(stats.now.income, stats.prev.income)} good="up" compare={money(stats.prev.income)} isCurrent={isCurrent}>
            <Sparkline
              values={cumulative(stats.dailyIncome)}
              color="var(--ok)"
              label="Income accumulated by day"
              titles={stats.days.map((d, i) => `${day(d)}: +${money(stats.dailyIncome[i]!)}`)}
            />
          </Tile>
          <Tile title="Expenses" value={money(stats.now.outcome)} change={percentChange(stats.now.outcome, stats.prev.outcome)} good="down" compare={money(stats.prev.outcome)} isCurrent={isCurrent}>
            <Sparkline values={stats.dailyOutcome} color="var(--bad)" label="Expenses by day" titles={stats.days.map((d, i) => `${day(d)}: ${money(stats.dailyOutcome[i]!)}`)} />
          </Tile>
          <section className="tile" aria-label="Income vs spending">
            <h2>Income vs spending</h2>
            <div className="tile-value">{ratio.percent === null ? '—' : `${ratio.percent}%`}</div>
            <div className={`small verdict ${ratio.verdict}`}>
              <span aria-hidden>{ratio.verdict === 'good' ? '●' : ratio.verdict === 'medium' ? '◐' : '▲'}</span> {VERDICT[ratio.verdict]}
            </div>
            <BarList
              label="Income and expenses"
              bars={[
                { label: 'Income', value: stats.now.income, display: money(stats.now.income), color: 'var(--ok)' },
                { label: 'Expenses', value: stats.now.outcome, display: money(stats.now.outcome), color: 'var(--bad)' },
              ]}
            />
          </section>
          <section className="tile" aria-label="Savings">
            <h2>Saved this month</h2>
            <div className={`tile-value ${saved < 0 ? 'bad' : ''}`}>{money(saved)}</div>
            <div className="muted small">
              {stats.now.income > 0 && `${Math.round((saved / stats.now.income) * 100)}% of income`}
              {savingsTotal !== undefined && ` · on savings accounts ${money(savingsTotal)}`}
            </div>
            <Sparkline
              values={cumulative(stats.dailyIncome.map((v, i) => v - stats.dailyOutcome[i]!))}
              label="Income minus expenses accumulated by day"
              titles={stats.days.map((d, i) => `${day(d)}: ${money(stats.dailyIncome[i]! - stats.dailyOutcome[i]!)}`)}
            />
          </section>
          <section className="tile" aria-label="Net worth">
            <h2>Net worth</h2>
            <div className={`tile-value ${summary.total < 0 ? 'bad' : ''}`}>{money(summary.total)}</div>
            <div className="muted small">accounts counted in the total balance</div>
            <dl className="worth small">
              {summary.groups
                .filter(g => g.group !== 'accounts')
                .map(g => (
                  <div key={g.group}>
                    <dt>{GROUP_TITLE[g.group]}</dt>
                    <dd className={`num ${g.total < 0 ? 'bad' : ''}`}>{money(g.total)}</dd>
                  </div>
                ))}
              {cover && (
                <div title={`Cards, accounts and savings in the total (${money(cover.liquid)}) over the average expenses of the last 3 full months`}>
                  <dt>Runway</dt>
                  <dd className="num">{cover.months === null ? '—' : `${cover.months} months`}</dd>
                </div>
              )}
            </dl>
          </section>
        </div>

        <section className="panel cats" aria-label="Expenses by category">
          <h2>Expenses: categories</h2>
          {slices.length === 0 ? (
            <p className="muted">No expenses this month.</p>
          ) : (
            <div className="cats-body">
              <Donut slices={slices} label="Expenses by category" active={hovered} onHover={setHovered} onSelect={openCategory} format={v => money(v)} />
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
          <section className="panel" aria-label="Planned today">
            <h2>Planned today</h2>
            {planned.length === 0 ? (
              <p className="muted">Nothing planned for today.</p>
            ) : (
              <ul className="plain">
                {planned.map(m => {
                  const kind = transactionKind(m, accounts)
                  const shown = shownAmount(m, kind, accounts)
                  const tag = m.tag?.[0] ? tags.get(m.tag[0])?.title : undefined
                  return (
                    <li key={m.id}>
                      <button className="list-row" onClick={() => setConfirming(m)} title="Confirm: record it as done">
                        <span>
                          {m.date < today && <span className="tag missed">Missed {day(m.date)}</span>}
                          {tag ?? m.payee ?? m.comment ?? kind}
                        </span>
                        <span className="num">{formatMoney(shown.units, code(shown.instrument))}</span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
          <section className="panel" aria-label={`No operations for ${STALE_DAYS} days`}>
            <h2>No operations for {STALE_DAYS}+ days</h2>
            {stale.length === 0 ? (
              <p className="muted">Every account was used recently.</p>
            ) : (
              <ul className="plain">
                {stale.map(({ account: a, last }) => (
                  <li key={a.id}>
                    <button className="list-row" onClick={() => toTransactions({ account: a.id })}>
                      <span>{a.title}</span>
                      <span className="muted small">{last ? `${daysBetween(last, today)} days, last ${day(last)}` : 'never used'}</span>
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
        vs {props.compare} {props.isCurrent ? 'same days last month' : 'last month'}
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
