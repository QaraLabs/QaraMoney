// Money as integer units of 1/10000 of the major unit (ZenMoney amounts have at most 4 decimals).
// Integers below 2^53 add exactly, so sums never touch floats (safe up to ~9e11 major units).

export type Units = number
export const SCALE = 10_000

/** Exact conversion of a ZenMoney JSON amount, through its decimal string. */
export function toUnits(amount: number): Units {
  const m = /^(-?)(\d+)(?:\.(\d{1,4}))?$/.exec(String(amount))
  // exponent form or more than 4 decimals: never seen; one rounding is still exact enough and not a sum
  if (!m) return Math.round(amount * SCALE)
  const units = Number(m[2]) * SCALE + Number((m[3] ?? '').padEnd(4, '0'))
  return m[1] ? -units : units
}

/** Back to a JSON amount for the API; integer / 10^4 prints as the exact decimal. */
export const fromUnits = (units: Units): number => units / SCALE

export const sumUnits = (values: Iterable<Units>): Units => {
  let total = 0
  for (const v of values) total += v
  return total
}

/** Decimal string without float rounding, e.g. 124505000 -> '12450.5'. */
export function toDecimalString(units: Units): string {
  const abs = Math.abs(units)
  const frac = String(abs % SCALE).padStart(4, '0').replace(/0+$/, '')
  return `${units < 0 ? '-' : ''}${Math.trunc(abs / SCALE)}${frac ? `.${frac}` : ''}`
}

/**
 * Converts between instruments. ZenMoney `instrument.rate` is the price of one unit in RUB (RUB = 1),
 * so amount_to = amount_from * rate_from / rate_to. Rates are current, not historical: the diff API has no history.
 * Rounded once to whole units; sum the converted integers, never the floats.
 */
export function convertUnits(units: Units, fromRate: number, toRate: number): Units {
  return fromRate === toRate ? units : Math.round((units * fromRate) / toRate)
}

const formatters = new Map<string, Intl.NumberFormat>()
let defaultLocale: string | undefined

/** Number format used when a caller passes no locale (the user's preference); undefined = the browser's. */
export const setMoneyLocale = (locale: string | undefined) => void (defaultLocale = locale)

/** Locale-formatted amount; `currency` is an ISO code (instrument.shortTitle). Display only. */
export function formatMoney(units: Units, currency?: string, locale = defaultLocale): string {
  const key = `${locale}|${currency}`
  let f = formatters.get(key)
  if (!f) {
    try {
      f = new Intl.NumberFormat(locale, currency ? { style: 'currency', currency, currencyDisplay: 'narrowSymbol' } : { maximumFractionDigits: 2 })
    } catch {
      // not an ISO 4217-shaped code (some ZenMoney instruments): plain number plus the code
      const plain = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 })
      return `${plain.format(toDecimalString(units) as Intl.StringNumericLiteral)} ${currency}`
    }
    formatters.set(key, f)
  }
  return f.format(toDecimalString(units) as Intl.StringNumericLiteral)
}
