// Client-side downloads (CSV of transactions for a period, the raw synced data as a JSON backup) and the JSON restore.
import { localDate, periodOf, restorePlan, serviceIds, transactionsCsv, type RestoreEntityPlan } from '@qaramoney/domain'
import type { DiffPayload } from '@qaramoney/zenmoney-api'
import { useMemo, useState, type ChangeEvent } from 'react'
import { useCollection, useList, useStore } from '../../data/hooks.ts'
import { locale, t, useT } from '../../i18n/index.ts'
import { download, downloadBackup, lastBackup, reminderOn, setReminder } from './backup.tsx'
import { ErrorText, message, useAction } from './ui.tsx'

export function ExportSettings() {
  const store = useStore()
  const transactions = useList('transaction')
  const accounts = useCollection('account')
  const tags = useCollection('tag')
  const merchants = useCollection('merchant')
  const instruments = useCollection('instrument')
  const user = useList('user')[0]
  const today = localDate()
  const [from, setFrom] = useState(() => periodOf(today, user?.monthStartDay).start)
  const [to, setTo] = useState(today)
  const [last, setLast] = useState(lastBackup)
  const [remind, setRemind] = useState(reminderOn)
  useT()
  const oldest = useMemo(() => transactions.reduce((m, t) => (!t.deleted && t.date < m ? t.date : m), today), [transactions, today])
  const count = useMemo(() => transactions.filter(t => !t.deleted && t.date >= from && t.date <= to).length, [transactions, from, to])

  const csv = () => download(`qaramoney-${from}-${to}.csv`, 'text/csv;charset=utf-8', transactionsCsv(transactions, { accounts, tags, merchants, instruments }, from, to))

  return (
    <>
      <div className="settings-card">
        <h2>{t('exp.csv')}</h2>
        <p className="muted small">{t('exp.csvHint')}</p>
        <div className="row2">
          <label>
            {t('exp.from')}
            <input type="date" value={from} max={to} onChange={e => setFrom(e.target.value)} />
          </label>
          <label>
            {t('exp.to')}
            <input type="date" value={to} min={from} onChange={e => setTo(e.target.value)} />
          </label>
        </div>
        <div className="settings-actions">
          <button className="button primary" onClick={csv} disabled={!from || !to || count === 0}>
            {t('exp.downloadCsv', { count })}
          </button>
          <button className="button link" onClick={() => (setFrom(oldest), setTo(today))}>
            {t('exp.allTime')}
          </button>
        </div>
      </div>
      <div className="settings-card">
        <h2>{t('exp.backup')}</h2>
        <p className="muted small">{t('exp.backupHint')}</p>
        <div className="settings-actions">
          <button className="button primary" onClick={() => downloadBackup(store) && setLast(lastBackup())}>
            {t('exp.downloadBackup')}
          </button>
          <span className="muted small">{last ? t('exp.lastBackup', { when: new Date(last).toLocaleString(locale()) }) : t('exp.noBackup')}</span>
        </div>
        <label className="inline">
          <input type="checkbox" checked={remind} onChange={e => (setReminder(e.target.checked), setRemind(e.target.checked))} /> {t('exp.remind')}
        </label>
      </div>
      <Restore />
    </>
  )
}

type Plan = { file: string; entities: RestoreEntityPlan[] }

/** Restore a JSON backup: preview what differs from the synced data, then push only new and changed rows. */
function Restore() {
  const store = useStore()
  const [plan, setPlan] = useState<Plan | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const { busy, error, setError, run } = useAction()
  useT()

  async function pick(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    e.target.value = ''
    setPlan(null)
    setDone(null)
    if (!f) return
    try {
      const { data } = store.snapshot()
      const ids = serviceIds(store.list('reminder'), store.list('account'))
      setPlan({ file: f.name, entities: restorePlan(JSON.parse(await f.text()), data as Record<string, Record<string, unknown>[]>, ids) })
      setError(null)
    } catch (err) {
      setError(err instanceof SyntaxError ? t('exp.notJson') : message(err))
    }
  }

  const rows = plan?.entities.reduce((n, p) => n + p.added.length + p.changed.length, 0) ?? 0
  const push = () =>
    run(async () => {
      if (!plan || !confirm(t('exp.restoreConfirm', { rows: t('n.rows', { count: rows }) }))) return
      const payload = Object.fromEntries(plan.entities.filter(p => p.added.length + p.changed.length).map(p => [p.name, [...p.added, ...p.changed]])) as DiffPayload
      await store.save(payload)
      setPlan(null)
      setDone(t('exp.restored', { rows: t('n.rows', { count: rows }) }))
    })

  return (
    <div className="settings-card">
      <h2>{t('exp.restoreTitle')}</h2>
      <p className="muted small">{t('exp.restoreHint')}</p>
      <label>
        {t('exp.file')}
        <input type="file" accept="application/json,.json" onChange={pick} />
      </label>
      {plan && (
        <>
          <table className="table restore-table">
            <thead>
              <tr>
                <th>{plan.file}</th>
                <th className="num">{t('exp.new')}</th>
                <th className="num">{t('exp.changed')}</th>
                <th className="num">{t('exp.unchanged')}</th>
                <th className="num">{t('exp.skipped')}</th>
              </tr>
            </thead>
            <tbody>
              {plan.entities.map(p => (
                <tr key={p.name}>
                  <td>{p.name}</td>
                  <td className="num">{p.added.length}</td>
                  <td className="num">{p.changed.length}</td>
                  <td className="num muted">{p.unchanged}</td>
                  <td className="num muted">{p.skipped}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="settings-actions">
            <button className="button primary" disabled={busy || rows === 0} onClick={push}>
              {busy ? t('exp.restoring') : rows ? t('exp.restoreRows', { rows: t('n.rows', { count: rows }) }) : t('exp.nothing')}
            </button>
            <button className="button link" onClick={() => setPlan(null)}>
              {t('cancel')}
            </button>
          </div>
        </>
      )}
      {done && <p className="ok small">{done}</p>}
      <ErrorText error={error} />
    </div>
  )
}
