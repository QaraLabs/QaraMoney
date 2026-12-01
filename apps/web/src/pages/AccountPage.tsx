// One account: balance over a date range, its operations, loan schedule, and the account menu (edit, in or out of the
// total, archive, delete when unused). Maths in @qaramoney/domain (account.ts).
import { accountBalance, addInterval, balanceHistory, convertUnits, daysBetween, formatMoney, loanSchedule, localDate, termEnd, toUnits, type Units } from '@qaramoney/domain'
import type { Transaction } from '@qaramoney/zenmoney-api'
import { useMemo, useState } from 'react'
import { Sparkline } from '../components/charts/Sparkline.tsx'
import { useCollection, useList, useStore } from '../data/hooks.ts'
import { dateFormat, errorText, t, useT } from '../i18n/index.ts'
import { Link, navigate } from '../router.tsx'
import { AccountForm, typeLabel } from './AccountForm.tsx'
import './accounts.css'
import { OperationPanel } from './OperationPanel.tsx'

const OPS_SHOWN = 50
const dayTitle = dateFormat({ day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const day = (d: string) => dayTitle.format(new Date(`${d}T00:00:00Z`))

export function AccountPage({ params }: { params: Record<string, string> }) {
  const store = useStore()
  const accounts = useCollection('account')
  const transactions = useList('transaction')
  const reminders = useList('reminder')
  const tags = useCollection('tag')
  const instrumentsById = useCollection('instrument')
  const user = useList('user')[0]
  useT()
  const today = localDate()
  const account = accounts.get(params.id ?? '')

  const [range, setRange] = useState(() => ({ from: addInterval(today, 'month', -3), to: today }))
  const [editing, setEditing] = useState(false)
  const [opened, setOpened] = useState<Transaction | null>(null)
  const [error, setError] = useState<string | null>(null)

  const own = useMemo(() => (account ? transactions.filter(x => !x.deleted && (x.incomeAccount === account.id || x.outcomeAccount === account.id)) : []), [account, transactions])
  const balance = useMemo(() => (account ? accountBalance(account, own) : 0), [account, own])
  const valid = range.from <= range.to
  const history = useMemo(() => (account && valid ? balanceHistory(account, own, { start: range.from, end: addInterval(range.to, 'day', 1) }) : null), [account, own, range, valid])
  const schedule = useMemo(() => (account?.type === 'loan' ? loanSchedule(account, -balance, today) : []), [account, balance, today])

  if (!account) return <section className="page">{accounts.size === 0 ? <p className="muted">{t('loading')}</p> : <p className="muted">{t('acc.noSuch')} <Link to="/accounts">{t('acc.all')}</Link></p>}</section>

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
  const inRange = own.filter(x => x.date >= range.from && x.date <= range.to).sort((a, b) => b.date.localeCompare(a.date) || b.created - a.created)
  const delta = (x: Transaction) => (x.incomeAccount === account.id ? toUnits(x.income) : 0) - (x.outcomeAccount === account.id ? toUnits(x.outcome) : 0)
  const label = (x: Transaction) => {
    const other = x.incomeAccount === account.id ? x.outcomeAccount : x.incomeAccount
    const tag = x.tag?.[0] ? tags.get(x.tag[0])?.title : undefined
    return tag ?? x.payee ?? (other && other !== account.id ? `${x.incomeAccount === account.id ? '←' : '→'} ${accounts.get(other)?.title ?? '?'}` : null) ?? x.comment ?? '—'
  }

  async function save(patch: Partial<typeof account>) {
    setError(null)
    try {
      await store.save({ account: [{ ...account!, ...patch }] })
    } catch (err) {
      setError(errorText(err))
    }
  }
  async function remove() {
    if (!user || !confirm(t('acc.deleteConfirm', { title: account!.title }))) return
    setError(null)
    try {
      await store.save({ deletion: [{ id: account!.id, object: 'account', user: user.id, stamp: 0 }] })
      navigate('/accounts')
    } catch (err) {
      setError(errorText(err))
    }
  }

  return (
    <section className="page acc-page">
      <header className="acc-head">
        <Link to="/accounts" className="button icon" aria-label={t('acc.all')}>
          ‹
        </Link>
        <div>
          <h1>{account.title}</h1>
          <div className="muted small">{[typeLabel(account.type), !account.inBalance && t('acc.notInTotal'), account.archive && t('acc.archived')].filter(Boolean).join(' · ')}</div>
        </div>
        <div className="acc-menu" role="group" aria-label={t('acc.actions')}>
          <button className="button" onClick={() => setEditing(true)}>
            {t('edit')}
          </button>
          {!isDebt && (
            <button className="button" onClick={() => save({ inBalance: !account.inBalance })}>
              {t(account.inBalance ? 'acc.removeFromTotal' : 'acc.countInTotalShort')}
            </button>
          )}
          <button className="button" onClick={() => save({ archive: !account.archive })}>
            {t(account.archive ? 'acc.unarchive' : 'archive')}
          </button>
          {!isDebt && (
            <button className="button danger" onClick={remove} disabled={used} title={used ? t('acc.deleteHint') : undefined}>
              {t('delete')}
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
            <div className="muted small">{t('balance')}</div>
            <div className={`dash-big num ${balance < 0 ? 'bad' : ''}`}>{money(balance)}</div>
            {converted && <div className="muted small">≈ {converted}</div>}
          </div>
          <div className="month-picker" role="group" aria-label={t('period')}>
            <button className="button icon" aria-label={t('earlier')} onClick={() => shift(-1)}>
              ‹
            </button>
            <input type="date" value={range.from} max={range.to} onChange={e => e.target.value && setRange({ ...range, from: e.target.value })} aria-label={t('from')} />
            <span className="muted">–</span>
            <input type="date" value={range.to} min={range.from} onChange={e => e.target.value && setRange({ ...range, to: e.target.value })} aria-label={t('to')} />
            <button className="button icon" aria-label={t('later')} onClick={() => shift(1)}>
              ›
            </button>
          </div>
        </div>
        {history && history.days.length > 0 && (
          <>
            <Sparkline values={history.balances} height={160} label={t('acc.balanceRange', { from: day(range.from), to: day(range.to) })} titles={history.days.map((d, i) => `${day(d)}: ${money(history.balances[i]!)}`)} />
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
        <section className="panel" aria-label={t('acc.terms')}>
          <h2>{typeLabel(account.type)}</h2>
          <p className="small">
            {t('acc.termsLine', { amount: money(toUnits(account.startBalance)), percent: account.percent ?? 0, from: day(account.startDate) })}
            {termEnd(account) && t('acc.termsTo', { to: day(termEnd(account)!) })}
            {account.type === 'loan' && balance < 0 && t('acc.remaining', { amount: money(-balance) })}
          </p>
          {schedule.length > 0 && (
            <>
              <p className="muted small">
                {t('acc.schedule', { count: schedule.length, payment: money(schedule[0]!.payment), interest: money(schedule.reduce((s, p) => s + p.interest, 0)) })}
              </p>
              <table className="acc-schedule small">
                <thead>
                  <tr>
                    <th>{t('date')}</th>
                    <th>{t('acc.payment')}</th>
                    <th>{t('acc.interestCol')}</th>
                    <th>{t('acc.principal')}</th>
                    <th>{t('acc.remainingCol')}</th>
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

      <section className="panel" aria-label={t('operations')}>
        <div className="acc-ops-head">
          <h2>{t('operations')}</h2>
          <Link to={`/transactions?${new URLSearchParams({ account: account.id, from: range.from, to: range.to })}`}>{t('acc.openInTransactions')}</Link>
        </div>
        {inRange.length === 0 ? (
          <p className="muted">{t('acc.noOps')}</p>
        ) : (
          <ul className="plain">
            {inRange.slice(0, OPS_SHOWN).map(x => {
              const v = delta(x)
              return (
                <li key={x.id}>
                  <button className="list-row acc-op" onClick={() => setOpened(x)}>
                    <span className="muted small">{day(x.date)}</span>
                    <span className="cat-title">{label(x)}</span>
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
        {inRange.length > OPS_SHOWN && <p className="muted small">{t('acc.latest', { shown: OPS_SHOWN, count: inRange.length })}</p>}
      </section>

      {editing && <AccountForm account={account} onClose={() => setEditing(false)} />}
      {opened && <OperationPanel target={{ mode: 'edit', transaction: opened }} onClose={() => setOpened(null)} />}
    </section>
  )
}
