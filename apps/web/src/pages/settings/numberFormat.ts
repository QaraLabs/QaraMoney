// Number / currency format preference, local only (like the theme). '' = the app language's locale.
import { setMoneyLocale } from '@qaramoney/domain'
import { locale } from '../../i18n/index.ts'

const KEY = 'qaramoney.numberFormat'

export const NUMBER_FORMATS: { locale: string; label: string }[] = [
  { locale: '', label: '' }, // label: set.numberDefault
  { locale: 'ru-RU', label: '1 234,56' },
  { locale: 'en-US', label: '1,234.56' },
  { locale: 'de-DE', label: '1.234,56' },
  { locale: 'de-CH', label: '1’234.56' },
]

export const getNumberFormat = () => {
  const v = localStorage.getItem(KEY) ?? ''
  return NUMBER_FORMATS.some(f => f.locale === v) ? v : ''
}

export function setNumberFormat(locale: string) {
  if (locale) localStorage.setItem(KEY, locale)
  else localStorage.removeItem(KEY)
  applyNumberFormat()
}

export const applyNumberFormat = () => setMoneyLocale(getNumberFormat() || locale())
