// Merchant (payee) editor. Hard-deleting a merchant is unsafe while operations use it (verified on the test account):
// ZenMoney re-creates a merchant with the same title for live operations, and it purged a deleted debt row that used one.
// So a used merchant can only be merged: its operations move to another merchant first, then it is deleted.
import { matchesQuery, relinkMerchant } from '@qaramoney/domain'
import type { Merchant } from '@qaramoney/zenmoney-api'
import { useMemo, useState } from 'react'
import { useCollection, useList, useStore } from '../../data/hooks.ts'
import { ErrorText, Sheet, useAction } from './ui.tsx'

const norm = (s: string) => s.trim().toLowerCase()
type Dialog = { kind: 'edit'; merchant: Merchant | null } | { kind: 'merge' | 'delete'; merchant: Merchant } | null

function useLinked() {
  const transaction = useList('transaction')
  const reminder = useList('reminder')
  const reminderMarker = useList('reminderMarker')
  return useMemo(() => ({ transaction, reminder, reminderMarker }), [transaction, reminder, reminderMarker])
}

export function MerchantsSettings() {
  const merchants = useCollection('merchant')
  const linked = useLinked()
  const [query, setQuery] = useState('')
  const [dialog, setDialog] = useState<Dialog>(null)

  const { used, deletedUse } = useMemo(() => {
    const used = new Map<string, number>()
    const deletedUse = new Map<string, number>()
    for (const t of linked.transaction) if (t.merchant) (t.deleted ? deletedUse : used).set(t.merchant, ((t.deleted ? deletedUse : used).get(t.merchant) ?? 0) + 1)
    for (const r of [...linked.reminder, ...linked.reminderMarker.filter(m => m.state !== 'deleted')]) if (r.merchant) used.set(r.merchant, (used.get(r.merchant) ?? 0) + 1)
    return { used, deletedUse }
  }, [linked])
  const dupes = useMemo(() => {
    const n = new Map<string, number>()
    for (const m of merchants.values()) n.set(norm(m.title), (n.get(norm(m.title)) ?? 0) + 1)
    return n
  }, [merchants])
  const rows = useMemo(
    () => [...merchants.values()].filter(m => matchesQuery(m.title.toLowerCase(), query)).sort((a, b) => a.title.localeCompare(b.title)),
    [merchants, query],
  )

  return (
    <>
      <div className="settings-toolbar">
        <input type="search" placeholder="Search merchants" value={query} onChange={e => setQuery(e.target.value)} aria-label="Search merchants" />
        <button className="button primary" onClick={() => setDialog({ kind: 'edit', merchant: null })}>
          Add merchant
        </button>
      </div>
      <table className="table settings-table">
        <thead>
          <tr>
            <th>Name</th>
            <th className="num">Operations</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map(m => (
            <tr key={m.id}>
              <td>
                <button className="button link name" onClick={() => setDialog({ kind: 'edit', merchant: m })}>
                  {m.title}
                </button>
                {(dupes.get(norm(m.title)) ?? 0) > 1 && <span className="tag debt">duplicate</span>}
              </td>
              <td className="num">{used.get(m.id) ?? 0}</td>
              <td className="row-actions">
                <button className="button link" onClick={() => setDialog({ kind: 'merge', merchant: m })} disabled={merchants.size < 2}>
                  Merge into…
                </button>
                <button className="button link danger" onClick={() => setDialog({ kind: 'delete', merchant: m })}>
                  Delete
                </button>
              </td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={3} className="muted">
                {merchants.size ? 'Nothing found.' : 'No merchants yet. They are created when you type a new payee in an operation.'}
              </td>
            </tr>
          )}
        </tbody>
      </table>
      {dialog?.kind === 'edit' && <MerchantForm merchant={dialog.merchant} onClose={() => setDialog(null)} />}
      {(dialog?.kind === 'merge' || dialog?.kind === 'delete') && (
        <RemoveMerchant merchant={dialog.merchant} merge={dialog.kind === 'merge'} used={used.get(dialog.merchant.id) ?? 0} deletedUse={deletedUse.get(dialog.merchant.id) ?? 0} onClose={() => setDialog(null)} />
      )}
    </>
  )
}

function MerchantForm({ merchant, onClose }: { merchant: Merchant | null; onClose: () => void }) {
  const store = useStore()
  const merchants = useCollection('merchant')
  const linked = useLinked()
  const user = useList('user')[0]
  const [title, setTitle] = useState(merchant?.title ?? '')
  const { busy, error, run } = useAction()
  const clash = [...merchants.values()].find(m => m.id !== merchant?.id && norm(m.title) === norm(title))
  // a rename also updates the payee text of operations that showed the old name
  const relinked = useMemo(() => (merchant ? relinkMerchant(linked, merchant, { id: merchant.id, title: title.trim() }) : null), [linked, merchant, title])
  const count = relinked ? relinked.transaction.length + relinked.reminder.length + relinked.reminderMarker.length : 0

  const save = () =>
    run(async () => {
      if (!user) throw new Error('No ZenMoney user loaded yet; sync first.')
      const t = title.trim()
      if (!t) throw new Error('Enter a name.')
      if (clash) throw new Error(`“${clash.title}” already exists. Use “Merge into…” to combine them.`)
      const row: Merchant = merchant ? { ...merchant, title: t } : { id: crypto.randomUUID(), user: user.id, changed: 0, title: t, mcc: null }
      await store.save({ merchant: [row], ...(relinked ?? {}) })
    })

  return (
    <Sheet
      title={merchant ? 'Rename merchant' : 'New merchant'}
      onClose={onClose}
      onSubmit={save}
      foot={
        <button className="button primary" disabled={busy || !!clash}>
          {busy ? 'Saving…' : merchant ? 'Save' : 'Create'}
        </button>
      }
    >
      <label>
        Name
        <input value={title} onChange={e => setTitle(e.target.value)} required maxLength={100} />
      </label>
      {clash && <p className="bad small">“{clash.title}” already exists. Use “Merge into…” to combine them.</p>}
      {count > 0 && <p className="muted small">The payee of {count} operation{count === 1 ? '' : 's'} that showed the old name is updated too.</p>}
      <ErrorText error={error} />
    </Sheet>
  )
}

function RemoveMerchant({ merchant, merge, used, deletedUse, onClose }: { merchant: Merchant; merge: boolean; used: number; deletedUse: number; onClose: () => void }) {
  const store = useStore()
  const merchants = useCollection('merchant')
  const linked = useLinked()
  const user = useList('user')[0]
  const others = useMemo(() => [...merchants.values()].filter(m => m.id !== merchant.id).sort((a, b) => a.title.localeCompare(b.title)), [merchants, merchant])
  // a duplicate is the natural target
  const [to, setTo] = useState(() => (others.find(m => norm(m.title) === norm(merchant.title)) ?? others[0])?.id ?? '')
  const { busy, error, run } = useAction()
  const blocked = !merge && used > 0

  const remove = () =>
    run(async () => {
      if (!user) throw new Error('No ZenMoney user loaded yet; sync first.')
      if (blocked) throw new Error('Merge it into another merchant instead.')
      const target = merge ? merchants.get(to) : undefined
      if (merge && !target) throw new Error('Choose the merchant to keep.')
      await store.save({ ...(target ? relinkMerchant(linked, merchant, target) : {}), deletion: [{ id: merchant.id, object: 'merchant', user: user.id, stamp: 0 }] })
    })

  return (
    <Sheet
      title={merge ? `Merge “${merchant.title}”` : `Delete “${merchant.title}”`}
      onClose={onClose}
      onSubmit={remove}
      foot={
        <button className={`button ${merge ? 'primary' : 'danger'}`} disabled={busy || blocked}>
          {busy ? 'Working…' : merge ? 'Merge' : 'Delete'}
        </button>
      }
    >
      {merge ? (
        <>
          <label>
            Keep
            <select value={to} onChange={e => setTo(e.target.value)}>
              {others.map(m => (
                <option key={m.id} value={m.id}>
                  {m.title}
                </option>
              ))}
            </select>
          </label>
          <p className="muted">
            {used} operation{used === 1 ? '' : 's'} (incl. repeats and planned) move to the merchant you keep, then “{merchant.title}” is deleted. A payee that showed “{merchant.title}” shows the kept name.
          </p>
        </>
      ) : blocked ? (
        <p className="bad">
          {used} operation{used === 1 ? '' : 's'} use it. ZenMoney would re-create it for them, so deleting does nothing useful: merge it into another merchant instead.
        </p>
      ) : (
        <p>No live operations use it. Deleting cannot be undone.</p>
      )}
      {deletedUse > 0 && (
        <p className="muted small">
          {deletedUse} deleted operation{deletedUse === 1 ? '' : 's'} still point at it; ZenMoney may purge them for good (they are already excluded from balances and reports).
        </p>
      )}
      <ErrorText error={error} />
    </Sheet>
  )
}
