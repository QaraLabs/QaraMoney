// Client-side downloads: CSV of transactions for a period, and the raw synced data as JSON.
import { localDate, periodOf, transactionsCsv } from '@qaramoney/domain'
import { useMemo, useState } from 'react'
import { useCollection, useList, useStore } from '../../data/hooks.ts'

function download(name: string, type: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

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
  const oldest = useMemo(() => transactions.reduce((m, t) => (!t.deleted && t.date < m ? t.date : m), today), [transactions, today])
  const count = useMemo(() => transactions.filter(t => !t.deleted && t.date >= from && t.date <= to).length, [transactions, from, to])

  const csv = () => download(`qaramoney-${from}-${to}.csv`, 'text/csv;charset=utf-8', transactionsCsv(transactions, { accounts, tags, merchants, instruments }, from, to))
  const json = () => {
    if (!confirm('The file is not encrypted and holds all your ZenMoney data (accounts, operations, plans). The token is not included. Continue?')) return
    download(`qaramoney-data-${today}.json`, 'application/json', JSON.stringify(store.snapshot(), null, 2))
  }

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
        <h2>Raw data as JSON</h2>
        <p className="muted small">Every synced ZenMoney object as is, plus the sync cursor. Useful for backups and debugging. Decrypted: keep the file safe.</p>
        <div className="settings-actions">
          <button className="button" onClick={json}>
            Download JSON
          </button>
        </div>
      </div>
    </>
  )
}
