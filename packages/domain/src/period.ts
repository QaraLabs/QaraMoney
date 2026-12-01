// Budget periods. ZenMoney stores budgets per month on the 1st (`budget.date = 'YYYY-MM-01'`) and the user picks
// `monthStartDay`. Assumption (not verified against the ZenMoney app): period "YYYY-MM" runs from day
// `monthStartDay` of that month up to, but excluding, the same day of the next month.
import type { IsoDate } from '@qaramoney/zenmoney-api'

/** Half-open range [start, end) of calendar dates. */
export interface Period {
  /** 'YYYY-MM', also the budget month (`${month}-01`). */
  month: string
  start: IsoDate
  end: IsoDate
}

const pad = (n: number) => String(n).padStart(2, '0')

function dayOf(year: number, month0: number, day: number): IsoDate {
  const last = new Date(Date.UTC(year, month0 + 1, 0)).getUTCDate()
  const d = new Date(Date.UTC(year, month0, Math.min(day, last)))
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
}

/** The period labelled `month` ('YYYY-MM'). Days past the month's end clamp to its last day. */
export function monthPeriod(month: string, monthStartDay = 1): Period {
  const [y, m] = month.split('-').map(Number) as [number, number]
  return { month: `${y}-${pad(m)}`, start: dayOf(y, m - 1, monthStartDay), end: dayOf(y, m, monthStartDay) }
}

/** The period that contains `date`. */
export function periodOf(date: IsoDate, monthStartDay = 1): Period {
  const [y, m] = date.split('-').map(Number) as [number, number]
  const here = monthPeriod(`${y}-${pad(m)}`, monthStartDay)
  if (date >= here.start) return here
  return monthPeriod(m === 1 ? `${y - 1}-12` : `${y}-${pad(m - 1)}`, monthStartDay)
}

/** Neighbour period: `delta` = -1 for previous, +1 for next. */
export function shiftPeriod(period: Period, delta: number, monthStartDay = 1): Period {
  const [y, m] = period.month.split('-').map(Number) as [number, number]
  const d = new Date(Date.UTC(y, m - 1 + delta, 1))
  return monthPeriod(`${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`, monthStartDay)
}

/** `date` moved by `n` days, weeks, months or years. Months and years keep the day, clamped to the month's end. */
export function addInterval(date: IsoDate, interval: 'day' | 'week' | 'month' | 'year', n: number): IsoDate {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number]
  if (interval === 'month') return dayOf(y, m - 1 + n, d)
  if (interval === 'year') return dayOf(y + n, m - 1, d)
  const t = new Date(Date.UTC(y, m - 1, d + (interval === 'week' ? 7 * n : n)))
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`
}

/** Local calendar date of `at` (the user's "today"). */
export const localDate = (at = new Date()): IsoDate => `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`
