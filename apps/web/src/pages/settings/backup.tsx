// JSON backup download and an opt-in reminder banner. localStorage holds only timestamps and the opt-in flag, no data.
import { localDate } from '@qaramoney/domain'
import { useState } from 'react'
import { useStore } from '../../data/hooks.ts'
import type { Store } from '../../data/store.ts'
import './settings.css'

const LAST = 'qaramoney.lastBackup'
const REMIND = 'qaramoney.backupReminder'
const SNOOZED = 'qaramoney.backupSnoozed'
const DAY = 86_400_000
const STALE_DAYS = 7

export function download(name: string, type: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export const lastBackup = (): number | null => Number(localStorage.getItem(LAST)) || null
export const reminderOn = () => localStorage.getItem(REMIND) === '1'
export const setReminder = (on: boolean) => (on ? localStorage.setItem(REMIND, '1') : localStorage.removeItem(REMIND))

/** Every synced object as is plus the sync cursor; restorable from Settings → Export. Returns false when cancelled. */
export function downloadBackup(store: Store): boolean {
  if (!confirm('The file is not encrypted and holds all your ZenMoney data (accounts, operations, plans). The token is not included. Continue?')) return false
  download(`qaramoney-data-${localDate()}.json`, 'application/json', JSON.stringify(store.snapshot(), null, 2))
  localStorage.setItem(LAST, String(Date.now()))
  return true
}

/** Shown at most once a day while the last backup is older than a week (or missing), if the user opted in. */
export function BackupReminder() {
  const store = useStore()
  const [hidden, setHidden] = useState(false)
  const now = Date.now()
  const last = lastBackup()
  if (hidden || !reminderOn() || (last !== null && now - last < STALE_DAYS * DAY) || now - (Number(localStorage.getItem(SNOOZED)) || 0) < DAY) return null
  const snooze = () => (localStorage.setItem(SNOOZED, String(now)), setHidden(true))
  return (
    <div className="backup-banner" role="status">
      <span>{last ? `Your last backup is ${Math.floor((now - last) / DAY)} days old.` : 'You have no backup yet.'}</span>
      <button className="button primary small" onClick={() => downloadBackup(store) && setHidden(true)}>
        Download backup now
      </button>
      <button className="button link small" onClick={snooze}>
        Tomorrow
      </button>
    </div>
  )
}
