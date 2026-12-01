// One account: balance over a date range, its operations, loan schedule, and the account menu (edit, in or out of the
// total, archive, delete when unused). Maths in @qaramoney/domain (account.ts).
import { accountBalance, addInterval, balanceHistory, convertUnits, daysBetween, formatMoney, loanSchedule, localDate, termEnd, toUnits, type Units } from '@qaramoney/domain'
import type { Transaction } from '@qaramoney/zenmoney-api'
import { useMemo, useState } from 'react'
import { Sparkline } from '../components/charts/Sparkline.tsx'
import { useCollection, useList, useStore } from '../data/hooks.ts'
import { Link, navigate } from '../router.tsx'
import { AccountForm, TYPE_LABEL } from './AccountForm.tsx'
import './accounts.css'
import { OperationPanel } from './OperationPanel.tsx'

const OPS_SHOWN = 50
const dayTitle = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const day = (d: string) => dayTitle.format(new Date(`${d}T00:00:00Z`))

export function AccountPage({ params }: { params: Record<string, string> }) {
  const store = useStore()
  const accounts = useCollection('account')
  const transactions = useList('transaction')
  const reminders = useList('reminder')
  const tags = useCollection('tag')
  const instrumentsById = useCollection('instrument')
  const user = useList('user')[0]
  const today = localDate()
  const account = accounts.get(params.id ?? '')

  const [range, setRange] = useState(() => ({ from: addInterval(today, 'month', -3), to: today }))
  const [editing, setEditing] = useState(false)
  const [opened, setOpened] = useState<Transaction | null>(null)
  const [error, setError] = useState<string | null>(null)

  const own = useMemo(() => (account ? transactions.filter(t => !t.deleted && (t.incomeAccount === account.id || t.outcomeAccount === account.id)) : []), [account, transactions])
  const balance = useMemo(() => (account ? accountBalance(account, own) : 0), [account, own])
  const valid = range.from <= range.to
  const history = useMemo(() => (account && valid ? balanceHistory(account, own, { start: range.from, end: addInterval(range.to, 'day', 1) }) : null), [account, own, range, valid])
  const schedule = useMemo(() => (account?.type === 'loan' ? loanSchedule(account, -balance, today) : []), [account, balance, today])

  if (!account) return <section className="page">{accounts.size === 0 ? <p className="muted">Loading…</p> : <p className="muted">No such account. <Link to="/accounts">All accounts</Link></p>}</section>

  const code = (id: number) => instrumentsById.get(String(id))?.shortTitle
  const accCode = code(account.instrument)
  const money = (u: Units) => formatMoney(u, accCode)
  const rate = (id: number | undefined) => instrumentsById.get(String(id))?.rate
  const fromRate = rate(account.instrument)
  const toRate = rate(user?.currency)
  const converted = account.instrument !== user?.currency && fromRate && toRate ? formatMoney(convertUnits(balance, fromRate, toRate), code(user!.currency)) : null
  const used = own.length > 0 || reminders.some(r => r.incomeAccount === account.id || r.outcomeAccount === account.id)
  const isDebt = account.type === 'debt'

  const span = daysBetween(range.from, range.to) + 1
  const shift = (dir: number) => setRange({ from: addInterval(range.from, 'day', dir * span), to: addInterval(range.to, 'day', dir * span) })
  const inRange = own.filter(t => t.date >= range.from && t.date <= range.to).sort((a, b) => b.date.localeCompare(a.date) || b.created - a.created)
  const delta = (t: Transaction) => (t.incomeAccount === account.id ? toUnits(t.income) : 0) - (t.outcomeAccount === account.id ? toUnits(t.outcome) : 0)
  const label = (t: Transaction) => {
    const other = t.incomeAccount === account.id ? t.outcomeAccount : t.incomeAccount
    const tag = t.tag?.[0] ? tags.get(t.tag[0])?.title : undefined
    return tag ?? t.payee ?? (other && other !== account.id ? `${t.incomeAccount === account.id ? '←' : '→'} ${accounts.get(other)?.title ?? '?'}` : null) ?? t.comment ?? '—'
  }

  async function save(patch: Partial<typeof account>) {
    setError(null)
    try {
      await store.save({ account: [{ ...account!, ...patch }] })
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }
  async function remove() {
    if (!user || !confirm(`Delete “${account!.title}”? It has no operations; this cannot be undone.`)) return
    setError(null)
    try {
      await store.save({ deletion: [{ id: account!.id, object: 'account', user: user.id, stamp: 0 }] })
      navigate('/accounts')
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  return (
    <section className="page acc-page">
      <header className="acc-head">
        <Link to="/accounts" className="button icon" aria-label="All accounts">
          ‹
        </Link>
        <div>
          <h1>{account.title}</h1>
          <div className="muted small">{[TYPE_LABEL[account.type] ?? account.type, !account.inBalance && 'not in total', account.archive && 'archived'].filter(Boolean).join(' · ')}</div>
        </div>
        <div className="acc-menu" role="group" aria-label="Account actions">
          <button className="button" onClick={() => setEditing(true)}>
            Edit
          </button>
          {!isDebt && (
            <button className="button" onClick={() => save({ inBalance: !account.inBalance })}>
              {account.inBalance ? 'Remove from total' : 'Count in total'}
            </button>
          )}
          <button className="button" onClick={() => save({ archive: !account.archive })}>
            {account.archive ? 'Unarchive' : 'Archive'}
          </button>
          {!isDebt && (
            <button className="button danger" onClick={remove} disabled={used} title={used ? 'Only an account without operations can be deleted' : undefined}>
              Delete
            </button>
          )}
        </div>
      </header>
      {error && (
        <p className="bad" role="alert">
          {error}
        </p>
      )}

      <div className="panel">
        <div className="acc-balance">
          <div>
            <div className="muted small">Balance</div>
            <div className={`dash-big num ${balance < 0 ? 'bad' : ''}`}>{money(balance)}</div>
            {converted && <div className="muted small">≈ {converted}</div>}
          </div>
          <div className="month-picker" role="group" aria-label="Period">
            <button className="button icon" aria-label="Earlier" onClick={() => shift(-1)}>
              ‹
            </button>
            <input type="date" value={range.from} max={range.to} onChange={e => e.target.value && setRange({ ...range, from: e.target.value })} aria-label="From" />
            <span className="muted">–</span>
            <input type="date" value={range.to} min={range.from} onChange={e => e.target.value && setRange({ ...range, to: e.target.value })} aria-label="To" />
            <button className="button icon" aria-label="Later" onClick={() => shift(1)}>
              ›
            </button>
          </div>
        </div>
        {history && history.days.length > 0 && (
          <>
            <Sparkline values={history.balances} height={160} label={`Balance from ${day(range.from)} to ${day(range.to)}`} titles={history.days.map((d, i) => `${day(d)}: ${money(history.balances[i]!)}`)} />
            <div className="acc-chart-ends muted small">
              <span>
                {day(history.days[0]!)}: {money(history.balances[0]!)}
              </span>
              <span>
                {day(history.days.at(-1)!)}: {money(history.balances.at(-1)!)}
              </span>
            </div>
          </>
        )}
      </div>

      {(account.type === 'loan' || account.type === 'deposit') && account.startDate && (
        <section className="panel" aria-label="Terms">
          <h2>{account.type === 'loan' ? 'Loan' : 'Deposit'}</h2>
          <p className="small">
            {money(toUnits(account.startBalance))} at {account.percent ?? 0}% from {day(account.startDate)}
            {termEnd(account) && ` to ${day(termEnd(account)!)}`}
            {account.type === 'loan' && balance < 0 && ` · remaining principal ${money(-balance)}`}
          </p>
          {schedule.length > 0 && (
            <>
              <p className="muted small">
                {schedule.length} payments of about {money(schedule[0]!.payment)}, interest in total {money(schedule.reduce((s, p) => s + p.interest, 0))} (annuity estimate).
              </p>
              <table className="acc-schedule small">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Payment</th>
                    <th>Interest</th>
                    <th>Principal</th>
                    <th>Remaining</th>
                  </tr>
                </thead>
                <tbody>
                  {schedule.map(p => (
                    <tr key={p.date}>
                      <td>{day(p.date)}</td>
                      <td className="num">{money(p.payment)}</td>
                      <td className="num">{money(p.interest)}</td>
                      <td className="num">{money(p.principal)}</td>
                      <td className="num">{money(p.remaining)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </section>
      )}

      <section className="panel" aria-label="Operations">
        <div className="acc-ops-head">
          <h2>Operations</h2>
          <Link to={`/transactions?${new URLSearchParams({ account: account.id, from: range.from, to: range.to })}`}>Open in Transactions</Link>
        </div>
        {inRange.length === 0 ? (
          <p className="muted">No operations in this period.</p>
        ) : (
          <ul className="plain">
            {inRange.slice(0, OPS_SHOWN).map(t => {
              const v = delta(t)
              return (
                <li key={t.id}>
                  <button className="list-row acc-op" onClick={() => setOpened(t)}>
                    <span className="muted small">{day(t.date)}</span>
                    <span className="cat-title">{label(t)}</span>
                    <span className={`num ${v > 0 ? 'ok' : ''}`}>
                      {v > 0 ? '+' : ''}
                      {money(v)}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
        {inRange.length > OPS_SHOWN && <p className="muted small">Showing the latest {OPS_SHOWN} of {inRange.length}.</p>}
      </section>

      {editing && <AccountForm account={account} onClose={() => setEditing(false)} />}
      {opened && <OperationPanel target={{ mode: 'edit', transaction: opened }} onClose={() => setOpened(null)} />}
    </section>
  )
}
