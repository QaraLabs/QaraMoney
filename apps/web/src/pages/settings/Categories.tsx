// Category (ZenMoney `tag`) editor: one parent level, whole objects saved; an icon id we have no picture for is kept.
import { CATEGORY_ICONS, hexToColor, matchesQuery, relinkTag, tagHex, tagIcon, tagTree } from '@qaramoney/domain'
import type { Tag } from '@qaramoney/zenmoney-api'
import { useMemo, useState } from 'react'
import { useCollection, useList, useStore } from '../../data/hooks.ts'
import { useT, type Key } from '../../i18n/index.ts'
import { ErrorText, Sheet, useAction } from './ui.tsx'

type Edit = { tag: Tag | null } | null

export function CategoriesSettings() {
  const store = useStore()
  const tags = useCollection('tag')
  const transactions = useList('transaction')
  const [query, setQuery] = useState('')
  const [archived, setArchived] = useState(false)
  const [edit, setEdit] = useState<Edit>(null)
  const [removing, setRemoving] = useState<Tag | null>(null)
  const t = useT()
  const { error, run } = useAction()

  const used = useMemo(() => {
    const n = new Map<string, number>()
    for (const t of transactions) if (!t.deleted) for (const id of t.tag ?? []) n.set(id, (n.get(id) ?? 0) + 1)
    return n
  }, [transactions])
  const rows = useMemo(() => {
    const tree = tagTree(tags.values())
    // a child matching the search keeps its parent visible
    const hit = (x: Tag) => (archived || !x.archive) && matchesQuery(x.title.toLowerCase(), query)
    return tree.filter(({ tag }) => hit(tag) || tree.some(r => r.tag.parent === tag.id && hit(r.tag)))
  }, [tags, query, archived])

  const children = (x: Tag) => [...tags.values()].filter(c => c.parent === x.id)
  /** Archiving a parent archives its subcategories; restoring a child restores its parent. */
  const toggleArchive = (x: Tag) => {
    const archive = !x.archive
    const parent = x.parent ? tags.get(x.parent) : undefined
    const batch = [x, ...(archive ? children(x) : parent?.archive ? [parent] : []), ...(!archive && !x.parent ? children(x) : [])]
    return run(() => store.save({ tag: [...new Set(batch)].map(x => ({ ...x, archive })) }))
  }

  return (
    <>
      <div className="settings-toolbar">
        <input type="search" placeholder={t('cat.search')} value={query} onChange={e => setQuery(e.target.value)} aria-label={t('cat.search')} />
        <label className="inline">
          <input type="checkbox" checked={archived} onChange={e => setArchived(e.target.checked)} /> {t('cat.showArchived')}
        </label>
        <button className="button primary" onClick={() => setEdit({ tag: null })}>
          {t('cat.add')}
        </button>
      </div>
      <ErrorText error={error} />
      <table className="table settings-table">
        <thead>
          <tr>
            <th>{t('name')}</th>
            <th>{t('cat.shownIn')}</th>
            <th>{t('cat.expenseType')}</th>
            <th className="num">{t('cat.operations')}</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map(({ tag, depth }) => (
            <tr key={tag.id} className={tag.archive ? 'archived' : undefined}>
              <td>
                <button className="button link name" style={{ paddingLeft: depth * 22 }} onClick={() => setEdit({ tag })}>
                  <TagBadge tag={tag} />
                  {tag.title}
                </button>
                {tag.archive && <span className="muted small"> {t('cat.archived')}</span>}
              </td>
              <td className="muted small">{[tag.showOutcome && t('cat.inExpenses'), tag.showIncome && t('cat.inIncome')].filter(Boolean).join(', ') || t('cat.hidden')}</td>
              <td className="muted small">{tag.showOutcome ? t(tag.required === false ? 'cat.optional' : 'cat.required') : ''}</td>
              <td className="num">{used.get(tag.id) ?? 0}</td>
              <td className="row-actions">
                <button className="button link" onClick={() => toggleArchive(tag)}>
                  {t(tag.archive ? 'restore' : 'archive')}
                </button>
                <button className="button link danger" onClick={() => setRemoving(tag)}>
                  {t('delete')}
                </button>
              </td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={5} className="muted">
                {t('cat.none')}
              </td>
            </tr>
          )}
        </tbody>
      </table>
      {edit && <TagForm tag={edit.tag} onClose={() => setEdit(null)} />}
      {removing && <DeleteTag tag={removing} onClose={() => setRemoving(null)} onArchive={() => toggleArchive(removing)} />}
    </>
  )
}

function TagForm({ tag, onClose }: { tag: Tag | null; onClose: () => void }) {
  const store = useStore()
  const tags = useCollection('tag')
  const user = useList('user')[0]
  const hasChildren = !!tag && [...tags.values()].some(t => t.parent === tag.id)
  const [f, setF] = useState(() => ({
    title: tag?.title ?? '',
    parent: tag?.parent ?? '',
    color: tagHex(tag?.color) ?? '#4f7cd8',
    showOutcome: tag?.showOutcome ?? true,
    showIncome: tag?.showIncome ?? false,
    budgetOutcome: tag?.budgetOutcome ?? true,
    budgetIncome: tag?.budgetIncome ?? false,
    required: tag?.required !== false,
    icon: tag?.icon ?? null,
  }))
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF(x => ({ ...x, [k]: v }))
  const { busy, error, run } = useAction()
  const t = useT()
  const parents = [...tags.values()].filter(x => !x.parent && x.id !== tag?.id && (!x.archive || x.id === f.parent)).sort((a, b) => a.title.localeCompare(b.title))

  const save = () =>
    run(async () => {
      if (!user) throw new Error(t('err.noUser'))
      const title = f.title.trim()
      if (!title) throw new Error(t('err.enterName'))
      const clash = [...tags.values()].find(x => x.id !== tag?.id && (x.parent ?? '') === f.parent && x.title.trim().toLowerCase() === title.toLowerCase())
      if (clash) throw new Error(t('cat.clash', { title: clash.title }))
      const base: Tag = tag ?? { id: crypto.randomUUID(), user: user.id, changed: 0, title, parent: null, icon: null, picture: null, color: null, showIncome: false, showOutcome: true, budgetIncome: false, budgetOutcome: true, required: true, archive: false, staticId: null }
      const row: Tag = { ...base, title, parent: f.parent || null, color: hexToColor(f.color), showOutcome: f.showOutcome, showIncome: f.showIncome, budgetOutcome: f.budgetOutcome, budgetIncome: f.budgetIncome, required: f.required, icon: f.icon }
      await store.save({ tag: [row] })
    })

  return (
    <Sheet
      title={t(tag ? 'cat.edit' : 'cat.new')}
      onClose={onClose}
      onSubmit={save}
      foot={
        <button className="button primary" disabled={busy}>
          {busy ? t('saving') : t(tag ? 'save' : 'create')}
        </button>
      }
    >
      <div className="row-color">
        <label>
          {t('name')}
          <input value={f.title} onChange={e => set('title', e.target.value)} required maxLength={100} />
        </label>
        <label>
          {t('cat.colour')}
          <input type="color" value={f.color} onChange={e => set('color', e.target.value)} />
        </label>
      </div>
      <label>
        {t('cat.parent')}
        <select value={f.parent} onChange={e => set('parent', e.target.value)} disabled={hasChildren}>
          <option value="">{t('cat.topLevel')}</option>
          {parents.map(p => (
            <option key={p.id} value={p.id}>
              {p.title}
            </option>
          ))}
        </select>
        {hasChildren && <span className="muted small">{t('cat.hasKids')}</span>}
      </label>
      <fieldset className="repeat">
        <legend>{t('cat.useFor')}</legend>
        <label className="inline">
          <input type="checkbox" checked={f.showOutcome} onChange={e => set('showOutcome', e.target.checked)} /> {t('cat.expenses')}
        </label>
        <label className="inline">
          <input type="checkbox" checked={f.showIncome} onChange={e => set('showIncome', e.target.checked)} /> {t('cat.income')}
        </label>
      </fieldset>
      <fieldset className="repeat">
        <legend>{t('nav.plans')}</legend>
        <label className="inline">
          <input type="checkbox" checked={f.budgetOutcome} onChange={e => set('budgetOutcome', e.target.checked)} /> {t('cat.inExpensePlan')}
        </label>
        <label className="inline">
          <input type="checkbox" checked={f.budgetIncome} onChange={e => set('budgetIncome', e.target.checked)} /> {t('cat.inIncomePlan')}
        </label>
      </fieldset>
      <label>
        {t('cat.expensesAre')}
        <select value={f.required ? 'required' : 'optional'} onChange={e => set('required', e.target.value === 'required')}>
          <option value="required">{t('cat.requiredLong')}</option>
          <option value="optional">{t('cat.optionalLong')}</option>
        </select>
      </label>
      <fieldset className="icon-picker">
        <legend>{t('cat.icon')}</legend>
        <div role="radiogroup" aria-label={t('cat.icon')}>
          <button type="button" role="radio" aria-checked={f.icon === null} onClick={() => set('icon', null)} title={t('cat.noIcon')} aria-label={t('cat.noIcon')}>
            <span className="color-dot" style={{ background: f.color }} aria-hidden />
          </button>
          {CATEGORY_ICONS.map(i => (
            <button key={i.id} type="button" role="radio" aria-checked={f.icon === i.id} onClick={() => set('icon', i.id)} title={t(`icon.${i.id}` as Key)} aria-label={t(`icon.${i.id}` as Key)}>
              {i.emoji}
            </button>
          ))}
        </div>
        {f.icon && !CATEGORY_ICONS.some(i => i.id === f.icon) && <span className="muted small">{t('cat.keptIcon', { icon: tagIcon(f.icon) ?? t('cat.noPicture') })}</span>}
      </fieldset>
      <ErrorText error={error} />
    </Sheet>
  )
}

/**
 * Verified on the test account: deleting a tag removes it from every operation (a transaction left without tags gets
 * `tag: null`), and deleting a parent deletes its subcategories too. So: children block the delete, and used tags
 * move their operations to a replacement first, in the same request.
 */
function DeleteTag({ tag, onClose, onArchive }: { tag: Tag; onClose: () => void; onArchive: () => Promise<boolean> }) {
  const store = useStore()
  const tags = useCollection('tag')
  const transaction = useList('transaction')
  const reminder = useList('reminder')
  const reminderMarker = useList('reminderMarker')
  const user = useList('user')[0]
  const [to, setTo] = useState('')
  const { busy, error, run } = useAction()
  const t = useT()
  const kids = [...tags.values()].filter(x => x.parent === tag.id)
  const relinked = useMemo(() => relinkTag({ transaction, reminder, reminderMarker }, tag.id, to || null), [transaction, reminder, reminderMarker, tag.id, to])
  const count = relinked.transaction.length + relinked.reminder.length + relinked.reminderMarker.length
  const others = tagTree([...tags.values()].filter(x => x.id !== tag.id && !x.archive))

  const remove = () =>
    run(async () => {
      if (!user) throw new Error(t('err.noUser'))
      if (kids.length) throw new Error(t('cat.moveKidsFirst'))
      await store.save({ ...relinked, deletion: [{ id: tag.id, object: 'tag', user: user.id, stamp: 0 }] })
    })

  return (
    <Sheet
      title={t('cat.deleteTitle', { title: tag.title })}
      onClose={onClose}
      onSubmit={remove}
      foot={
        <>
          {!tag.archive && (
            <button type="button" className="button" onClick={() => onArchive().then(ok => ok && onClose())}>
              {t('cat.archiveInstead')}
            </button>
          )}
          <button className="button danger" disabled={busy || kids.length > 0}>
            {busy ? t('deleting') : t('delete')}
          </button>
        </>
      }
    >
      <p>{t('cat.deleteText')}</p>
      {kids.length > 0 ? (
        <p className="bad">
          {t('cat.kids', { count: kids.length, names: kids.map(k => k.title).join(', ') })}
        </p>
      ) : count > 0 ? (
        <label>
          {t('cat.used', { count })}
          <select value={to} onChange={e => setTo(e.target.value)}>
            <option value="">{t('cat.uncategorised')}</option>
            {others.map(({ tag: x, depth }) => (
              <option key={x.id} value={x.id}>
                {depth ? '— ' : ''}
                {x.title}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <p className="muted">{t('cat.unused')}</p>
      )}
      <p className="muted small">{t('cat.budgetsGone')}</p>
      <ErrorText error={error} />
    </Sheet>
  )
}

/** The category's icon on its colour, or just the colour dot. */
function TagBadge({ tag }: { tag: Pick<Tag, 'icon' | 'color'> }) {
  const emoji = tagIcon(tag.icon)
  const background = tagHex(tag.color) ?? 'var(--border)'
  return emoji ? (
    <span className="tag-icon" style={{ background }} aria-hidden>
      {emoji}
    </span>
  ) : (
    <span className="color-dot" style={{ background }} aria-hidden />
  )
}
