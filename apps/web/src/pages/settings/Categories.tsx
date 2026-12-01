// Category (ZenMoney `tag`) editor: one parent level, whole objects saved; an icon id we have no picture for is kept.
import { CATEGORY_ICONS, hexToColor, matchesQuery, relinkTag, tagHex, tagIcon, tagTree } from '@qaramoney/domain'
import type { Tag } from '@qaramoney/zenmoney-api'
import { useMemo, useState } from 'react'
import { useCollection, useList, useStore } from '../../data/hooks.ts'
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
  const { error, run } = useAction()

  const used = useMemo(() => {
    const n = new Map<string, number>()
    for (const t of transactions) if (!t.deleted) for (const id of t.tag ?? []) n.set(id, (n.get(id) ?? 0) + 1)
    return n
  }, [transactions])
  const rows = useMemo(() => {
    const tree = tagTree(tags.values())
    // a child matching the search keeps its parent visible
    const hit = (t: Tag) => (archived || !t.archive) && matchesQuery(t.title.toLowerCase(), query)
    return tree.filter(({ tag }) => hit(tag) || tree.some(r => r.tag.parent === tag.id && hit(r.tag)))
  }, [tags, query, archived])

  const children = (t: Tag) => [...tags.values()].filter(c => c.parent === t.id)
  /** Archiving a parent archives its subcategories; restoring a child restores its parent. */
  const toggleArchive = (t: Tag) => {
    const archive = !t.archive
    const parent = t.parent ? tags.get(t.parent) : undefined
    const batch = [t, ...(archive ? children(t) : parent?.archive ? [parent] : []), ...(!archive && !t.parent ? children(t) : [])]
    return run(() => store.save({ tag: [...new Set(batch)].map(x => ({ ...x, archive })) }))
  }

  return (
    <>
      <div className="settings-toolbar">
        <input type="search" placeholder="Search categories" value={query} onChange={e => setQuery(e.target.value)} aria-label="Search categories" />
        <label className="inline">
          <input type="checkbox" checked={archived} onChange={e => setArchived(e.target.checked)} /> Show archived
        </label>
        <button className="button primary" onClick={() => setEdit({ tag: null })}>
          Add category
        </button>
      </div>
      <ErrorText error={error} />
      <table className="table settings-table">
        <thead>
          <tr>
            <th>Name</th>
            <th>Shown in</th>
            <th>Expense type</th>
            <th className="num">Operations</th>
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
                {tag.archive && <span className="muted small"> archived</span>}
              </td>
              <td className="muted small">{[tag.showOutcome && 'expenses', tag.showIncome && 'income'].filter(Boolean).join(', ') || 'hidden'}</td>
              <td className="muted small">{tag.showOutcome ? (tag.required === false ? 'optional' : 'required') : ''}</td>
              <td className="num">{used.get(tag.id) ?? 0}</td>
              <td className="row-actions">
                <button className="button link" onClick={() => toggleArchive(tag)}>
                  {tag.archive ? 'Restore' : 'Archive'}
                </button>
                <button className="button link danger" onClick={() => setRemoving(tag)}>
                  Delete
                </button>
              </td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={5} className="muted">
                No categories.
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
  const parents = [...tags.values()].filter(t => !t.parent && t.id !== tag?.id && (!t.archive || t.id === f.parent)).sort((a, b) => a.title.localeCompare(b.title))

  const save = () =>
    run(async () => {
      if (!user) throw new Error('No ZenMoney user loaded yet; sync first.')
      const title = f.title.trim()
      if (!title) throw new Error('Enter a name.')
      const clash = [...tags.values()].find(t => t.id !== tag?.id && (t.parent ?? '') === f.parent && t.title.trim().toLowerCase() === title.toLowerCase())
      if (clash) throw new Error(`“${clash.title}” already exists at this level.`)
      const base: Tag = tag ?? { id: crypto.randomUUID(), user: user.id, changed: 0, title, parent: null, icon: null, picture: null, color: null, showIncome: false, showOutcome: true, budgetIncome: false, budgetOutcome: true, required: true, archive: false, staticId: null }
      const row: Tag = { ...base, title, parent: f.parent || null, color: hexToColor(f.color), showOutcome: f.showOutcome, showIncome: f.showIncome, budgetOutcome: f.budgetOutcome, budgetIncome: f.budgetIncome, required: f.required, icon: f.icon }
      await store.save({ tag: [row] })
    })

  return (
    <Sheet
      title={tag ? 'Edit category' : 'New category'}
      onClose={onClose}
      onSubmit={save}
      foot={
        <button className="button primary" disabled={busy}>
          {busy ? 'Saving…' : tag ? 'Save' : 'Create'}
        </button>
      }
    >
      <div className="row-color">
        <label>
          Name
          <input value={f.title} onChange={e => set('title', e.target.value)} required maxLength={100} />
        </label>
        <label>
          Colour
          <input type="color" value={f.color} onChange={e => set('color', e.target.value)} />
        </label>
      </div>
      <label>
        Parent category
        <select value={f.parent} onChange={e => set('parent', e.target.value)} disabled={hasChildren}>
          <option value="">None (top level)</option>
          {parents.map(p => (
            <option key={p.id} value={p.id}>
              {p.title}
            </option>
          ))}
        </select>
        {hasChildren && <span className="muted small">It has subcategories, so it stays at the top level (ZenMoney allows one level).</span>}
      </label>
      <fieldset className="repeat">
        <legend>Use for</legend>
        <label className="inline">
          <input type="checkbox" checked={f.showOutcome} onChange={e => set('showOutcome', e.target.checked)} /> Expenses
        </label>
        <label className="inline">
          <input type="checkbox" checked={f.showIncome} onChange={e => set('showIncome', e.target.checked)} /> Income
        </label>
      </fieldset>
      <fieldset className="repeat">
        <legend>Plans</legend>
        <label className="inline">
          <input type="checkbox" checked={f.budgetOutcome} onChange={e => set('budgetOutcome', e.target.checked)} /> Show in the expense plan
        </label>
        <label className="inline">
          <input type="checkbox" checked={f.budgetIncome} onChange={e => set('budgetIncome', e.target.checked)} /> Show in the income plan
        </label>
      </fieldset>
      <label>
        Expenses in this category are
        <select value={f.required ? 'required' : 'optional'} onChange={e => set('required', e.target.value === 'required')}>
          <option value="required">Required (groceries, rent, transport)</option>
          <option value="optional">Optional (cafes, taxi, entertainment)</option>
        </select>
      </label>
      <fieldset className="icon-picker">
        <legend>Icon</legend>
        <div role="radiogroup" aria-label="Icon">
          <button type="button" role="radio" aria-checked={f.icon === null} onClick={() => set('icon', null)} title="No icon" aria-label="No icon">
            <span className="color-dot" style={{ background: f.color }} aria-hidden />
          </button>
          {CATEGORY_ICONS.map(i => (
            <button key={i.id} type="button" role="radio" aria-checked={f.icon === i.id} onClick={() => set('icon', i.id)} title={i.label} aria-label={i.label}>
              {i.emoji}
            </button>
          ))}
        </div>
        {f.icon && !CATEGORY_ICONS.some(i => i.id === f.icon) && <span className="muted small">Its ZenMoney icon ({tagIcon(f.icon) ?? 'no picture here'}) is kept unless you pick another.</span>}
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
  const kids = [...tags.values()].filter(t => t.parent === tag.id)
  const relinked = useMemo(() => relinkTag({ transaction, reminder, reminderMarker }, tag.id, to || null), [transaction, reminder, reminderMarker, tag.id, to])
  const count = relinked.transaction.length + relinked.reminder.length + relinked.reminderMarker.length
  const others = tagTree([...tags.values()].filter(t => t.id !== tag.id && !t.archive))

  const remove = () =>
    run(async () => {
      if (!user) throw new Error('No ZenMoney user loaded yet; sync first.')
      if (kids.length) throw new Error('Move or delete its subcategories first.')
      await store.save({ ...relinked, deletion: [{ id: tag.id, object: 'tag', user: user.id, stamp: 0 }] })
    })

  return (
    <Sheet
      title={`Delete “${tag.title}”`}
      onClose={onClose}
      onSubmit={remove}
      foot={
        <>
          {!tag.archive && (
            <button type="button" className="button" onClick={() => onArchive().then(ok => ok && onClose())}>
              Archive instead
            </button>
          )}
          <button className="button danger" disabled={busy || kids.length > 0}>
            {busy ? 'Deleting…' : 'Delete'}
          </button>
        </>
      }
    >
      <p>Deleting cannot be undone. Archiving hides the category from forms and keeps the history.</p>
      {kids.length > 0 ? (
        <p className="bad">
          It has {kids.length} subcategor{kids.length === 1 ? 'y' : 'ies'} ({kids.map(k => k.title).join(', ')}). ZenMoney would delete them with it: move or delete them first.
        </p>
      ) : count > 0 ? (
        <label>
          {count} operation{count === 1 ? '' : 's'} (incl. repeats and planned) use it. Move them to
          <select value={to} onChange={e => setTo(e.target.value)}>
            <option value="">No category (they become uncategorised)</option>
            {others.map(({ tag: t, depth }) => (
              <option key={t.id} value={t.id}>
                {depth ? '— ' : ''}
                {t.title}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <p className="muted">No operations use it.</p>
      )}
      <p className="muted small">Its plans (budgets) are removed by ZenMoney.</p>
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
