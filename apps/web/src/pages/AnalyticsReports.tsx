// Analytics reports: a 12-month overview (net worth, savings rate, required vs optional expenses) and a year in review.
// Maths in @qaramoney/domain (monthReport, yearReview); amounts at current rates.
import { DEBTS, monthPeriod, monthReport, NO_CATEGORY, shiftPeriod, TRANSFERS, yearReview, type ReportInput, type Units } from '@qaramoney/domain'
import { useMemo, useState } from 'react'
import { BarList } from '../components/charts/BarList.tsx'
import { seriesColor } from '../components/charts/colors.ts'
import { Columns } from '../components/charts/Columns.tsx'
import { Sparkline } from '../components/charts/Sparkline.tsx'
import { dateFormat, t } from '../i18n/index.ts'
import { Link } from '../router.tsx'

type Money = (u: Units) => string
const monthAbbr = dateFormat({ month: 'short', timeZone: 'UTC' })
// chart axes fit three letters: 'Feb', 'Фев' (Russian short months are longer, e.g. 'февр.')
const monthShort = { format: (d: Date) => monthAbbr.format(d).replace('.', '').slice(0, 3) }
const monthLong = dateFormat({ month: 'long', year: 'numeric', timeZone: 'UTC' })
const dayShort = dateFormat({ day: 'numeric', month: 'short', timeZone: 'UTC' })

/** The group titles packages/domain makes up (no category, transfers, debts) are English: translated by their key. */
export function flowTitle(key: string, title: string): string {
  if (key === NO_CATEGORY) return t(title === 'No place' ? 'an.noPlace' : 'noCategory')
  if (key === TRANSFERS) return t('an.transfers')
  if (key === DEBTS) return t('an.debts')
  if (key.startsWith(`${TRANSFERS}:`)) return title.replace(/^(To|From) (.*)$/, (_, dir: string, name: string) => t(dir === 'To' ? 'an.toAccount' : 'an.fromAccount', { title: name }))
  if (key.startsWith(`${DEBTS}:`) && title === 'Unknown') return t('an.unknown')
  return title
}
const asDate = (month: string) => new Date(`${month}-01T00:00:00Z`)
const pct = (part: Units, whole: Units) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : '—')

export function OverviewReport({ input, current, startDay, money }: { input: ReportInput; current: string; startDay: number; money: Money }) {
  const report = useMemo(() => {
    const last = monthPeriod(current, startDay)
    return monthReport(input, Array.from({ length: 12 }, (_, i) => shiftPeriod(last, i - 11, startDay)))
  }, [input, current, startDay])
  const labels = report.months.map(m => monthShort.format(asDate(m)))
  const worth = report.netWorth
  const change = worth[worth.length - 1]! - worth[0]!
  const required = report.required.reduce((s, v) => s + v, 0)
  const optional = report.optional.reduce((s, v) => s + v, 0)
  const split = [
    { key: 'required', label: t('rep.required'), color: seriesColor(0), values: report.required },
    { key: 'optional', label: t('rep.optional'), color: seriesColor(1), values: report.optional },
  ]

  return (
    <div className="an-report">
      <section className="panel" aria-label={t('acc.netWorth')}>
        <h2>{t('rep.netWorth12')}</h2>
        <div className="tile-value num">{money(worth[worth.length - 1]!)}</div>
        <div className={`small ${change >= 0 ? 'ok' : 'bad'}`}>
          {change >= 0 ? '+' : '−'}
          {t('rep.since', { amount: money(Math.abs(change)), month: monthLong.format(asDate(report.months[0]!)) })}
        </div>
        <Sparkline values={worth} titles={report.months.map((m, i) => `${monthLong.format(asDate(m))}: ${money(worth[i]!)}`)} label={t('rep.netWorthByMonth')} height={90} />
        <p className="muted small">{t('rep.netWorthHint')}</p>
      </section>

      <section className="panel" aria-label={t('rep.reqOpt')}>
        <h2>{t('rep.reqVsOpt')}</h2>
        <p className="small">
          {t('rep.reqLine', { required: money(required), rp: pct(required, required + optional), optional: money(optional), op: pct(optional, required + optional) })}
        </p>
        <Columns series={split} labels={labels} titles={report.months.map((m, i) => t('rep.reqTitle', { month: monthLong.format(asDate(m)), required: money(report.required[i]!), optional: money(report.optional[i]!) }))} label={t('rep.reqByMonth')} height={160} />
        <ul className="an-legend">
          {split.map(s => (
            <li key={s.key}>
              <span className="swatch" style={{ background: s.color }} aria-hidden /> {s.label}
            </li>
          ))}
        </ul>
        <p className="muted small">{t('rep.reqHint')}</p>
      </section>

      <section className="panel an-wide" aria-label={t('rep.savingsRate')}>
        <h2>{t('rep.savingsRate')}</h2>
        <table className="table an-table">
          <thead>
            <tr>
              <th>{t('month')}</th>
              <th className="num">{t('income')}</th>
              <th className="num">{t('expenses')}</th>
              <th className="num">{t('rep.saved')}</th>
              <th className="num">{t('rep.rate')}</th>
            </tr>
          </thead>
          <tbody>
            {report.months.map((m, i) => {
              const rate = report.savingsRate[i] ?? null
              return (
                <tr key={m}>
                  <td>{monthLong.format(asDate(m))}</td>
                  <td className="num">{money(report.income[i]!)}</td>
                  <td className="num">{money(report.expense[i]!)}</td>
                  <td className="num">{money(report.income[i]! - report.expense[i]!)}</td>
                  <td className={`num ${rate === null ? 'muted' : rate >= 0 ? 'ok' : 'bad'}`}>{rate === null ? '—' : `${rate}%`}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </section>
    </div>
  )
}

export function YearReport({ input, today, startDay, money }: { input: ReportInput; today: string; startDay: number; money: Money }) {
  const thisYear = Number(today.slice(0, 4))
  const years = useMemo(() => {
    let first = thisYear
    for (const x of input.transactions) if (!x.deleted) first = Math.min(first, Number(x.date.slice(0, 4)))
    return Array.from({ length: thisYear - first + 1 }, (_, i) => thisYear - i)
  }, [input.transactions, thisYear])
  const [year, setYear] = useState(thisYear)
  const review = useMemo(
    () => yearReview(input, Array.from({ length: 12 }, (_, i) => monthPeriod(`${year}-${String(i + 1).padStart(2, '0')}`, startDay))),
    [input, year, startDay],
  )
  const saved = review.income - review.expense
  const big = review.biggest?.transaction
  const bigTitle = big ? big.payee?.trim() || (big.merchant ? input.merchants.get(big.merchant)?.title : undefined) || (big.tag?.[0] ? input.tags.get(big.tag[0])?.title : undefined) || t('rep.noPayee') : ''

  return (
    <div className="an-report">
      <div className="an-year-head an-wide">
        <label>
          {t('plan.year')}{' '}
          <select value={year} onChange={e => setYear(Number(e.target.value))}>
            {years.map(y => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="an-tiles an-wide">
        <section className="tile">
          <h2>{t('income')}</h2>
          <div className="tile-value num">{money(review.income)}</div>
        </section>
        <section className="tile">
          <h2>{t('expenses')}</h2>
          <div className="tile-value num">{money(review.expense)}</div>
        </section>
        <section className="tile">
          <h2>{t('rep.saved')}</h2>
          <div className={`tile-value num ${saved >= 0 ? 'ok' : 'bad'}`}>{money(saved)}</div>
          <div className="muted small">{t('rep.ofIncome', { percent: pct(saved, review.income) })}</div>
        </section>
        <section className="tile">
          <h2>{t('rep.biggest')}</h2>
          {big ? (
            <>
              <div className="tile-value num">{money(review.biggest!.units)}</div>
              <Link className="small" to={`/transactions?${new URLSearchParams({ from: big.date, to: big.date })}`}>
                {bigTitle}, {dayShort.format(new Date(`${big.date}T00:00:00Z`))}
              </Link>
            </>
          ) : (
            <p className="muted small">{t('rep.noExpenses')}</p>
          )}
        </section>
      </div>

      <section className="panel" aria-label={t('rep.topCategories')}>
        <h2>{t('rep.topCategories')}</h2>
        {review.topCategories.length ? <BarList label={t('rep.topCategories')} bars={review.topCategories.map((g, i) => ({ label: flowTitle(g.key, g.title), value: g.total, display: money(g.total), color: seriesColor(i) }))} /> : <p className="muted small">{t('an.nothingHere')}</p>}
      </section>
      <section className="panel" aria-label={t('rep.topPlaces')}>
        <h2>{t('rep.topPlaces')}</h2>
        {review.topPlaces.length ? <BarList label={t('rep.topPlaces')} bars={review.topPlaces.map(g => ({ label: g.title, value: g.total, display: money(g.total) }))} /> : <p className="muted small">{t('an.nothingHere')}</p>}
      </section>

      <section className="panel an-wide" aria-label={t('rep.incomeExpensesByMonth')}>
        <h2>{t('rep.monthByMonth')}</h2>
        <table className="table an-table">
          <thead>
            <tr>
              <th>{t('month')}</th>
              <th className="num">{t('income')}</th>
              <th className="num">{t('expenses')}</th>
              <th className="num">{t('rep.net')}</th>
            </tr>
          </thead>
          <tbody>
            {review.months.map((m, i) => {
              const net = review.monthlyIncome[i]! - review.monthlyExpense[i]!
              return (
                <tr key={m}>
                  <td>{monthLong.format(asDate(m))}</td>
                  <td className="num">{money(review.monthlyIncome[i]!)}</td>
                  <td className="num">{money(review.monthlyExpense[i]!)}</td>
                  <td className={`num ${net > 0 ? 'ok' : net < 0 ? 'bad' : 'muted'}`}>{money(net)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </section>
    </div>
  )
}
