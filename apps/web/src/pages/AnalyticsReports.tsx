// Analytics reports: a 12-month overview (net worth, savings rate, required vs optional expenses) and a year in review.
// Maths in @qaramoney/domain (monthReport, yearReview); amounts at current rates.
import { monthPeriod, monthReport, shiftPeriod, yearReview, type ReportInput, type Units } from '@qaramoney/domain'
import { useMemo, useState } from 'react'
import { BarList } from '../components/charts/BarList.tsx'
import { seriesColor } from '../components/charts/colors.ts'
import { Columns } from '../components/charts/Columns.tsx'
import { Sparkline } from '../components/charts/Sparkline.tsx'
import { Link } from '../router.tsx'

type Money = (u: Units) => string
const monthShort = new Intl.DateTimeFormat(undefined, { month: 'short', timeZone: 'UTC' })
const monthLong = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' })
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
    { key: 'required', label: 'Required', color: seriesColor(0), values: report.required },
    { key: 'optional', label: 'Optional', color: seriesColor(1), values: report.optional },
  ]

  return (
    <div className="an-report">
      <section className="panel" aria-label="Net worth">
        <h2>Net worth, last 12 months</h2>
        <div className="tile-value num">{money(worth[worth.length - 1]!)}</div>
        <div className={`small ${change >= 0 ? 'ok' : 'bad'}`}>
          {change >= 0 ? '+' : '−'}
          {money(Math.abs(change))} since {monthLong.format(asDate(report.months[0]!))}
        </div>
        <Sparkline values={worth} titles={report.months.map((m, i) => `${monthLong.format(asDate(m))}: ${money(worth[i]!)}`)} label="Net worth at the end of each month" height={90} />
        <p className="muted small">Accounts counted in the total, rebuilt from operations. Other currencies use today's rates: rate history is not available.</p>
      </section>

      <section className="panel" aria-label="Required and optional expenses">
        <h2>Required vs optional expenses</h2>
        <p className="small">
          Required {money(required)} ({pct(required, required + optional)}) · Optional {money(optional)} ({pct(optional, required + optional)})
        </p>
        <Columns series={split} labels={labels} titles={report.months.map((m, i) => `${monthLong.format(asDate(m))}: required ${money(report.required[i]!)}, optional ${money(report.optional[i]!)}`)} label="Required and optional expenses by month" height={160} />
        <ul className="an-legend">
          {split.map(s => (
            <li key={s.key}>
              <span className="swatch" style={{ background: s.color }} aria-hidden /> {s.label}
            </li>
          ))}
        </ul>
        <p className="muted small">Set per category in Settings → Categories; no category counts as required.</p>
      </section>

      <section className="panel an-wide" aria-label="Savings rate">
        <h2>Savings rate</h2>
        <table className="table an-table">
          <thead>
            <tr>
              <th>Month</th>
              <th className="num">Income</th>
              <th className="num">Expenses</th>
              <th className="num">Saved</th>
              <th className="num">Rate</th>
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
    for (const t of input.transactions) if (!t.deleted) first = Math.min(first, Number(t.date.slice(0, 4)))
    return Array.from({ length: thisYear - first + 1 }, (_, i) => thisYear - i)
  }, [input.transactions, thisYear])
  const [year, setYear] = useState(thisYear)
  const review = useMemo(
    () => yearReview(input, Array.from({ length: 12 }, (_, i) => monthPeriod(`${year}-${String(i + 1).padStart(2, '0')}`, startDay))),
    [input, year, startDay],
  )
  const saved = review.income - review.expense
  const big = review.biggest?.transaction
  const bigTitle = big ? big.payee?.trim() || (big.merchant ? input.merchants.get(big.merchant)?.title : undefined) || (big.tag?.[0] ? input.tags.get(big.tag[0])?.title : undefined) || 'No payee' : ''

  return (
    <div className="an-report">
      <div className="an-year-head an-wide">
        <label>
          Year{' '}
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
          <h2>Income</h2>
          <div className="tile-value num">{money(review.income)}</div>
        </section>
        <section className="tile">
          <h2>Expenses</h2>
          <div className="tile-value num">{money(review.expense)}</div>
        </section>
        <section className="tile">
          <h2>Saved</h2>
          <div className={`tile-value num ${saved >= 0 ? 'ok' : 'bad'}`}>{money(saved)}</div>
          <div className="muted small">{pct(saved, review.income)} of income</div>
        </section>
        <section className="tile">
          <h2>Biggest expense</h2>
          {big ? (
            <>
              <div className="tile-value num">{money(review.biggest!.units)}</div>
              <Link className="small" to={`/transactions?${new URLSearchParams({ from: big.date, to: big.date })}`}>
                {bigTitle}, {new Date(`${big.date}T00:00:00Z`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' })}
              </Link>
            </>
          ) : (
            <p className="muted small">No expenses.</p>
          )}
        </section>
      </div>

      <section className="panel" aria-label="Top categories">
        <h2>Top categories</h2>
        {review.topCategories.length ? <BarList label="Top categories" bars={review.topCategories.map((g, i) => ({ label: g.title, value: g.total, display: money(g.total), color: seriesColor(i) }))} /> : <p className="muted small">Nothing here.</p>}
      </section>
      <section className="panel" aria-label="Top places">
        <h2>Top places</h2>
        {review.topPlaces.length ? <BarList label="Top places" bars={review.topPlaces.map(g => ({ label: g.title, value: g.total, display: money(g.total) }))} /> : <p className="muted small">Nothing here.</p>}
      </section>

      <section className="panel an-wide" aria-label="Income and expenses by month">
        <h2>Month by month</h2>
        <table className="table an-table">
          <thead>
            <tr>
              <th>Month</th>
              <th className="num">Income</th>
              <th className="num">Expenses</th>
              <th className="num">Net</th>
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
