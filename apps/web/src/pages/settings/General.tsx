// Main currency and period start day are ZenMoney `user` fields (whole object saved); theme and number format are local.
import { formatMoney, toUnits } from '@qaramoney/domain'
import type { User } from '@qaramoney/zenmoney-api'
import { useMemo, useState, type FormEvent } from 'react'
import { useCollection, useList, useStore } from '../../data/hooks.ts'
import { useT } from '../../i18n/index.ts'
import { LangToggle, ThemeToggle } from '../../shell/Shell.tsx'
import { setDisplayCurrency, useDisplayCurrency } from './displayCurrency.ts'
import { getNumberFormat, NUMBER_FORMATS, setNumberFormat } from './numberFormat.ts'
import { ErrorText, useAction } from './ui.tsx'

// shortcut: 1–28 so every month has the day; widen if ZenMoney's own apps allow 29–31 (not checked).
const DAYS = Array.from({ length: 28 }, (_, i) => i + 1)

export function GeneralSettings() {
  const user = useList('user')[0]
  const instruments = useCollection('instrument')
  const [format, setFormat] = useState(getNumberFormat)
  const t = useT()
  const display = useDisplayCurrency(null, id => instruments.has(String(id)))
  const currencies = useMemo(() => [...instruments.values()].sort((a, b) => a.shortTitle.localeCompare(b.shortTitle)), [instruments])
  return (
    <>
      {user ? <UserForm user={user} /> : <p className="muted">{t('set.loadingUser')}</p>}
      <div className="settings-card">
        <h2>{t('set.browser')}</h2>
        <div className="field">
          <span>{t('language')}</span>
          <LangToggle />
        </div>
        <div className="field">
          <span>{t('theme')}</span>
          <ThemeToggle />
        </div>
        <label>
          {t('set.numberFormat')}
          <select value={format} onChange={e => (setNumberFormat(e.target.value), setFormat(e.target.value))}>
            {NUMBER_FORMATS.map(f => (
              <option key={f.locale} value={f.locale}>
                {f.label || t('set.numberDefault')}
              </option>
            ))}
          </select>
          <span className="muted small">{t('set.example', { value: formatMoney(toUnits(1234567.89), instruments.get(String(user?.currency))?.shortTitle) })}</span>
        </label>
        <label>
          {t('set.reportsIn')}
          <select value={display ?? ''} onChange={e => setDisplayCurrency(Number(e.target.value) || null)}>
            <option value="">{t('set.mainCurrency')}{user ? ` (${instruments.get(String(user.currency))?.shortTitle ?? '?'})` : ''}</option>
            {currencies.map(i => (
              <option key={i.id} value={i.id}>
                {i.shortTitle} · {i.title}
              </option>
            ))}
          </select>
          <span className="muted small">{t('set.reportsHint')}</span>
        </label>
      </div>
    </>
  )
}

function UserForm({ user }: { user: User }) {
  const store = useStore()
  const instruments = useCollection('instrument')
  const [currency, setCurrency] = useState(user.currency)
  const [startDay, setStartDay] = useState(user.monthStartDay)
  const [saved, setSaved] = useState(false)
  const t = useT()
  const { busy, error, run } = useAction()
  const currencies = useMemo(() => [...instruments.values()].sort((a, b) => a.shortTitle.localeCompare(b.shortTitle)), [instruments])
  const dirty = currency !== user.currency || startDay !== user.monthStartDay

  async function save(e: FormEvent) {
    e.preventDefault()
    setSaved(await run(() => store.save({ user: [{ ...user, currency, monthStartDay: startDay }] })))
  }

  return (
      <form className="settings-card" onSubmit={save}>
        <h2>{t('set.account')}</h2>
        <p className="muted small">{t('set.accountHint')}</p>
        <label>
          {t('set.mainCurrency')}
          <select value={currency} onChange={e => (setCurrency(Number(e.target.value)), setSaved(false))} >
            {currencies.map(i => (
              <option key={i.id} value={i.id}>
                {i.shortTitle} · {i.title}
              </option>
            ))}
          </select>
          <span className="muted small">{t('set.mainHint')}</span>
        </label>
        <label>
          {t('set.startDay')}
          <select value={startDay} onChange={e => (setStartDay(Number(e.target.value)), setSaved(false))} >
            {DAYS.map(d => (
              <option key={d} value={d}>
                {d === 1 ? t('set.calendarMonth') : d}
              </option>
            ))}
          </select>
          <span className="muted small">{t('set.startDayHint')}</span>
        </label>
        <ErrorText error={error} />
        <div className="settings-actions">
          <button className="button primary" disabled={busy || !dirty}>
            {busy ? t('saving') : t('save')}
          </button>
          {saved && !dirty && <span className="ok small">{t('saved')}</span>}
        </div>
      </form>
  )
}
