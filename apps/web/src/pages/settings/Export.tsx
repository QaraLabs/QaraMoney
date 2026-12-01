// Client-side downloads (CSV of transactions for a period, the raw synced data as a JSON backup) and the JSON restore.
import { localDate, periodOf, restorePlan, serviceIds, transactionsCsv, type RestoreEntityPlan } from '@qaramoney/domain'
import type { DiffPayload } from '@qaramoney/zenmoney-api'
import { useMemo, useState, type ChangeEvent } from 'react'
import { useCollection, useList, useStore } from '../../data/hooks.ts'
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
  const oldest = useMemo(() => transactions.reduce((m, t) => (!t.deleted && t.date < m ? t.date : m), today), [transactions, today])
  const count = useMemo(() => transactions.filter(t => !t.deleted && t.date >= from && t.date <= to).length, [transactions, from, to])

  const csv = () => download(`qaramoney-${from}-${to}.csv`, 'text/csv;charset=utf-8', transactionsCsv(transactions, { accounts, tags, merchants, instruments }, from, to))

  return (
    <>
      <div className="settings-card">
        <h2>Operations as CSV</h2>
        <p className="muted small">ZenMoney's export layout: “;”-separated, UTF-8 with BOM (opens in Excel and Numbers), amounts with a dot. Deleted operations are left out.</p>
        <div className="row2">
          <label>
            From
            <input type="date" value={from} max={to} onChange={e => setFrom(e.target.value)} />
          </label>
          <label>
            To
            <input type="date" value={to} min={from} onChange={e => setTo(e.target.value)} />
          </label>
        </div>
        <div className="settings-actions">
          <button className="button primary" onClick={csv} disabled={!from || !to || count === 0}>
            Download CSV ({count})
          </button>
          <button className="button link" onClick={() => (setFrom(oldest), setTo(today))}>
            All time
          </button>
        </div>
      </div>
      <div className="settings-card">
        <h2>Backup (JSON)</h2>
        <p className="muted small">Every synced ZenMoney object as is, plus the sync cursor. Restorable below. Decrypted: keep the file safe.</p>
        <div className="settings-actions">
          <button className="button primary" onClick={() => downloadBackup(store) && setLast(lastBackup())}>
            Download backup now
          </button>
          <span className="muted small">{last ? `Last backup from this browser: ${new Date(last).toLocaleString()}` : 'No backup from this browser yet.'}</span>
        </div>
        <label className="inline">
          <input type="checkbox" checked={remind} onChange={e => (setReminder(e.target.checked), setRemind(e.target.checked))} /> Remind me when the last backup is older than 7 days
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
      setError(err instanceof SyntaxError ? 'The file is not valid JSON.' : message(err))
    }
  }

  const rows = plan?.entities.reduce((n, p) => n + p.added.length + p.changed.length, 0) ?? 0
  const push = () =>
    run(async () => {
      if (!plan || !confirm(`Write ${rows} row${rows === 1 ? '' : 's'} to ZenMoney? Changed rows overwrite the current versions; nothing is deleted.`)) return
      const payload = Object.fromEntries(plan.entities.filter(p => p.added.length + p.changed.length).map(p => [p.name, [...p.added, ...p.changed]])) as DiffPayload
      await store.save(payload)
      setPlan(null)
      setDone(`Restored ${rows} row${rows === 1 ? '' : 's'}.`)
    })

  return (
    <div className="settings-card">
      <h2>Restore from a JSON backup</h2>
      <p className="muted small">
        Compares the file with your current ZenMoney data and writes back only rows that are missing or different. It never deletes anything and skips rows the backup has as deleted. Reference data (currencies, banks), the settings of existing accounts and planned operations already done are not touched.
      </p>
      <label>
        Backup file
        <input type="file" accept="application/json,.json" onChange={pick} />
      </label>
      {plan && (
        <>
          <table className="table restore-table">
            <thead>
              <tr>
                <th>{plan.file}</th>
                <th className="num">New</th>
                <th className="num">Changed</th>
                <th className="num">Unchanged</th>
                <th className="num">Skipped</th>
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
              {busy ? 'Restoring…' : rows ? `Restore ${rows} row${rows === 1 ? '' : 's'}` : 'Nothing to restore'}
            </button>
            <button className="button link" onClick={() => setPlan(null)}>
              Cancel
            </button>
          </div>
        </>
      )}
      {done && <p className="ok small">{done}</p>}
      <ErrorText error={error} />
    </div>
  )
}
