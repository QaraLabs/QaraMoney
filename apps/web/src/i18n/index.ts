// Own tiny i18n: typed dictionaries, `{name}` interpolation, plural forms by Intl.PluralRules. Language is local only.
import { useSyncExternalStore } from 'react'
import { en, type Key, type Msg } from './en.ts'
import { ru } from './ru.ts'

export type { Key }
export type Lang = 'en' | 'ru'
export const LANGS: { id: Lang; label: string }[] = [
  { id: 'en', label: 'English' },
  { id: 'ru', label: 'Русский' },
]
const DICTS: Record<Lang, Record<Key, Msg>> = { en, ru }
const KEY = 'qaramoney.lang'
const listeners = new Set<() => void>()

const stored = typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY)
const browser = typeof navigator !== 'undefined' && /^ru\b/i.test(navigator.language) ? 'ru' : 'en'
let lang: Lang = stored === 'ru' || stored === 'en' ? stored : browser

export const getLang = () => lang
/** BCP 47 locale for Intl: dates, months, weekdays and the default number format. */
export const locale = () => (lang === 'ru' ? 'ru-RU' : 'en-US')

export function setLang(next: Lang) {
  lang = next
  localStorage.setItem(KEY, next)
  document.documentElement.lang = next
  listeners.forEach(l => l())
}

const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l))
export const onLangChange = subscribe
export const useLang = () => useSyncExternalStore(subscribe, getLang)

type Params = Record<string, string | number>
const plurals = new Map<string, Intl.PluralRules>()

/** Translation in the active language; a plural message picks its form by `params.count`. */
export function t(key: Key, params: Params = {}, language: Lang = lang): string {
  let m = DICTS[language][key]
  if (typeof m !== 'string') {
    let rules = plurals.get(language)
    if (!rules) plurals.set(language, (rules = new Intl.PluralRules(language)))
    m = m[rules.select(Number(params.count ?? 0))] ?? m.other
  }
  const fmt = (v: string | number) => (typeof v === 'number' ? v.toLocaleString(language === 'ru' ? 'ru-RU' : 'en-US') : v)
  return m.replace(/\{(\w+)\}/g, (s, name: string) => (name in params ? fmt(params[name]!) : s))
}

export const isKey = (k: string): k is Key => k in en

/** `t`, re-rendering the component when the language changes. */
export function useT() {
  useLang()
  return t
}

/** Error text for the UI: known English messages (packages/domain, the app) are translated, others shown as is. */
export function errorText(e: unknown): string {
  const text = e instanceof Error ? e.message : String(e)
  const key = (Object.keys(en) as Key[]).find(k => k.startsWith('err.') && en[k] === text)
  return key ? t(key) : text
}

const dateFormats = new Map<string, Intl.DateTimeFormat>()
/** A date format in the active locale, resolved on each call so it follows a language switch; first letter capitalised. */
export function dateFormat(options: Intl.DateTimeFormatOptions) {
  const get = () => {
    const k = `${lang}|${JSON.stringify(options)}`
    let f = dateFormats.get(k)
    if (!f) dateFormats.set(k, (f = new Intl.DateTimeFormat(locale(), options)))
    return f
  }
  return { format: (d?: Date | number) => capitalise(get().format(d)) }
}

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
