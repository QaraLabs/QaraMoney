// Merchant (payee) editor. Hard-deleting a merchant is unsafe while operations use it (verified on the test account):
// ZenMoney re-creates a merchant with the same title for live operations, and it purged a deleted debt row that used one.
// So a used merchant can only be merged: its operations move to another merchant first, then it is deleted.
import { matchesQuery, relinkMerchant } from '@qaramoney/domain'
import type { Merchant } from '@qaramoney/zenmoney-api'
import { useMemo, useState } from 'react'
import { useCollection, useList, useStore } from '../../data/hooks.ts'
import { useT } from '../../i18n/index.ts'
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
  const t = useT()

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
        <input type="search" placeholder={t('mer.search')} value={query} onChange={e => setQuery(e.target.value)} aria-label={t('mer.search')} />
        <button className="button primary" onClick={() => setDialog({ kind: 'edit', merchant: null })}>
          {t('mer.add')}
        </button>
      </div>
      <table className="table settings-table">
        <thead>
          <tr>
            <th>{t('name')}</th>
            <th className="num">{t('cat.operations')}</th>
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
                {(dupes.get(norm(m.title)) ?? 0) > 1 && <span className="tag debt">{t('mer.duplicate')}</span>}
              </td>
              <td className="num">{used.get(m.id) ?? 0}</td>
              <td className="row-actions">
                <button className="button link" onClick={() => setDialog({ kind: 'merge', merchant: m })} disabled={merchants.size < 2}>
                  {t('mer.mergeInto')}
                </button>
                <button className="button link danger" onClick={() => setDialog({ kind: 'delete', merchant: m })}>
                  {t('delete')}
                </button>
              </td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={3} className="muted">
                {merchants.size ? t('nothingFound') : t('mer.none')}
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
  const t = useT()
  const clash = [...merchants.values()].find(m => m.id !== merchant?.id && norm(m.title) === norm(title))
  // a rename also updates the payee text of operations that showed the old name
  const relinked = useMemo(() => (merchant ? relinkMerchant(linked, merchant, { id: merchant.id, title: title.trim() }) : null), [linked, merchant, title])
  const count = relinked ? relinked.transaction.length + relinked.reminder.length + relinked.reminderMarker.length : 0

  const save = () =>
    run(async () => {
      if (!user) throw new Error(t('err.noUser'))
      const name = title.trim()
      if (!name) throw new Error(t('err.enterName'))
      if (clash) throw new Error(t('mer.clash', { title: clash.title }))
      const row: Merchant = merchant ? { ...merchant, title: name } : { id: crypto.randomUUID(), user: user.id, changed: 0, title: name, mcc: null }
      await store.save({ merchant: [row], ...(relinked ?? {}) })
    })

  return (
    <Sheet
      title={t(merchant ? 'mer.rename' : 'mer.new')}
      onClose={onClose}
      onSubmit={save}
      foot={
        <button className="button primary" disabled={busy || !!clash}>
          {busy ? t('saving') : t(merchant ? 'save' : 'create')}
        </button>
      }
    >
      <label>
        {t('name')}
        <input value={title} onChange={e => setTitle(e.target.value)} required maxLength={100} />
      </label>
      {clash && <p className="bad small">{t('mer.clash', { title: clash.title })}</p>}
      {count > 0 && <p className="muted small">{t('mer.renamed', { count })}</p>}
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
  const t = useT()
  const blocked = !merge && used > 0

  const remove = () =>
    run(async () => {
      if (!user) throw new Error(t('err.noUser'))
      if (blocked) throw new Error(t('mer.mergeInstead'))
      const target = merge ? merchants.get(to) : undefined
      if (merge && !target) throw new Error(t('mer.chooseKeep'))
      await store.save({ ...(target ? relinkMerchant(linked, merchant, target) : {}), deletion: [{ id: merchant.id, object: 'merchant', user: user.id, stamp: 0 }] })
    })

  return (
    <Sheet
      title={t(merge ? 'mer.mergeTitle' : 'cat.deleteTitle', { title: merchant.title })}
      onClose={onClose}
      onSubmit={remove}
      foot={
        <button className={`button ${merge ? 'primary' : 'danger'}`} disabled={busy || blocked}>
          {busy ? t('mer.working') : t(merge ? 'mer.merge' : 'delete')}
        </button>
      }
    >
      {merge ? (
        <>
          <label>
            {t('mer.keep')}
            <select value={to} onChange={e => setTo(e.target.value)}>
              {others.map(m => (
                <option key={m.id} value={m.id}>
                  {m.title}
                </option>
              ))}
            </select>
          </label>
          <p className="muted">
            {t('mer.mergeText', { count: used, title: merchant.title })}
          </p>
        </>
      ) : blocked ? (
        <p className="bad">
          {t('mer.blocked', { count: used })}
        </p>
      ) : (
        <p>{t('mer.unused')}</p>
      )}
      {deletedUse > 0 && (
        <p className="muted small">
          {t('mer.deletedUse', { count: deletedUse })}
        </p>
      )}
      <ErrorText error={error} />
    </Sheet>
  )
}
