import { useState, type FormEvent } from 'react'
import { Navigate, useParams } from 'react-router-dom'
import { Card } from '../../ui/Card'
import { PillButton } from '../../ui/PillButton'
import { ErrorText, PageHeader, TextInput, useAction } from '../../ui/forms'
import { ColorPicker, IconPicker } from '../../ui/palette'
import { categoryIcon } from '../../ui/iconCatalog'
import { categoriesOf, useLedger, type Ledger } from '../../data/hooks'
import type { Category, CategoryType } from '../../data/types'
import { categoryColor, categoryColorKey } from '../budgets/parts'
import { addCategory, recolorCategory, renameCategory, saveOrder, setCategoryArchived, setCategoryIcon } from './actions'
import { activeNamed, archivedNamed, reorderList } from './order'
import { useDragSort } from '../../ui/useDragSort'
import { RowMenu } from '../../ui/RowMenu'

const TITLES: Record<CategoryType, string> = { budget: 'Budget categories', expense: 'Expense categories', topup: 'Top-up categories' }

/** One of the user's three lists: add, rename, recolour, reorder, archive, restore (FR-3.x). */
export default function CategoriesPage() {
  const { type } = useParams()
  const l = useLedger()
  if (type !== 'budget' && type !== 'expense' && type !== 'topup') return <Navigate to="/settings" replace />
  if (!l || !l.me) return <p className="text-muted">Loading…</p>
  const me = l.me
  const list = categoriesOf(l, me, type, true)
  return <ListBody l={l} me={me} type={type} list={list} />
}

function ListBody({ l, me, type, list }: { l: Ledger; me: string; type: CategoryType; list: Category[] }) {
  const [name, setName] = useState('')
  const [restore, setRestore] = useState<Category | null>(null)
  const { busy, error, setError, run } = useAction()
  const archived = list.filter((c) => c.archived_at)
  const sort = useDragSort(list.filter((c) => !c.archived_at), (from, to, shown) => {
    // A category with no colour chosen takes one from its place in the list, so keep the colour it shows now.
    const changed = reorderList(shown, from, to).map((c) => (c.color ? c : { ...c, color: categoryColorKey(l, c) }))
    if (changed.length) void run(() => saveOrder(changed))
  })
  const active = sort.list
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const n = name.trim()
    if (!n) return
    setRestore(null)
    setError(null)
    if (activeNamed(list, n)) return setError(`“${n}” is already in this list.`)
    const old = archivedNamed(list, n)
    if (old) return setRestore(old)
    void run(async () => { await addCategory(me, type, n, (active.at(-1)?.sort ?? 0) + 1); setName('') })
  }
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={TITLES[type]} />
      <p className="text-sm text-muted">Shared budgets use their owner's lists. Archived categories stay on old records.</p>
      <Card>
        <ul className="divide-y divide-border">
          {active.map((c, i) => (
            <CategoryRow key={c.id} l={l} c={c} row={sort.rowProps(c.id, i)} handle={sort.handleProps(c.id, c.name)} />
          ))}
        </ul>
        <form onSubmit={submit} className="mt-3 flex gap-2">
          <TextInput aria-label="New category name" maxLength={40} placeholder="New category" value={name} onChange={(e) => { setName(e.target.value); setRestore(null); setError(null) }} />
          <PillButton type="submit" disabled={busy || !name.trim()}>Add</PillButton>
        </form>
        {restore ? (
          <div role="status" className="mt-3 flex flex-col gap-2 rounded-input bg-yellow/30 p-3 text-sm">
            <p>“{restore.name}” is archived. Restore it instead, so old records and new ones share one category?</p>
            <div className="flex gap-2">
              <PillButton className="min-h-10 px-4 text-sm" disabled={busy}
                onClick={() => void run(async () => { await setCategoryArchived(restore, false); setRestore(null); setName('') })}>Restore instead</PillButton>
              <PillButton variant="ghost" className="min-h-10 px-4 text-sm" onClick={() => setRestore(null)}>Cancel</PillButton>
            </div>
          </div>
        ) : null}
        <div className="mt-2"><ErrorText>{error}</ErrorText></div>
      </Card>
      {archived.length ? (
        <Card>
          <h2 className="font-semibold">Archived</h2>
          <ul className="mt-1 divide-y divide-border">{archived.map((c) => <CategoryRow key={c.id} l={l} c={c} />)}</ul>
        </Card>
      ) : null}
    </div>
  )
}

type RowProps = ReturnType<ReturnType<typeof useDragSort>['rowProps']>
type HandleProps = ReturnType<ReturnType<typeof useDragSort>['handleProps']>

const glyph = (d: string) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>
)
const ICONS = {
  icon: glyph('M12 3l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.4 6.8 19.1l1-5.8-4.3-4.1 5.9-.9z'),
  colour: glyph('M12 3a9 9 0 1 0 0 18c1.1 0 1.6-.9 1.2-1.8-.5-1.1.2-2.2 1.4-2.2H17a4 4 0 0 0 4-4c0-5.5-4-10-9-10zM7.5 12h.01M10 7.5h.01M15 8h.01'),
  rename: glyph('M4 20h4L19 9l-4-4L4 16zM14 6l4 4'),
  archive: glyph('M3 5h18v4H3zM5 9v10h14V9M10 13h4'),
}

function CategoryRow({ l, c, row, handle }: { l: Ledger; c: Category; row?: RowProps; handle?: HandleProps }) {
  const [mode, setMode] = useState<'view' | 'rename' | 'colour' | 'icon'>('view')
  const [name, setName] = useState(c.name)
  const { busy, error, run } = useAction()
  const textBtn = 'min-h-11 rounded-full px-3 text-sm font-semibold hover:bg-track disabled:text-muted'
  return (
    <li {...row} className="bg-surface py-2 data-[dragging]:rounded-xl data-[dragging]:shadow-[0_10px_30px_-10px_rgb(0_0_0/0.4)]">
      {mode === 'rename' ? (
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void run(async () => { await renameCategory(c, name); setMode('view') }) }}>
          <TextInput aria-label={`Rename ${c.name}`} maxLength={40} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          <PillButton type="submit" disabled={busy || !name.trim()}>Save</PillButton>
          <PillButton variant="ghost" onClick={() => { setName(c.name); setMode('view') }}>Cancel</PillButton>
        </form>
      ) : (
        <div className="flex items-center gap-1">
          {handle ? (
            <button type="button" {...handle} className="-ml-2 grid h-11 w-9 shrink-0 place-items-center rounded-full text-muted hover:bg-track select-none">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                {[6, 12, 18].flatMap((y) => [9, 15].map((x) => <circle key={`${x}${y}`} cx={x} cy={y} r="1.7" />))}
              </svg>
            </button>
          ) : null}
          <span className="flex min-w-0 flex-1 items-center gap-3">
            {categoryIcon(c)
              ? <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-base" style={{ background: categoryColor(l, c) }}>{categoryIcon(c)}</span>
              : <span aria-hidden className="mx-2 h-4 w-4 shrink-0 rounded-full border border-black/10" style={{ background: categoryColor(l, c) }} />}
            <span className={`truncate ${c.archived_at ? 'text-muted' : 'font-medium'}`}>{c.name}</span>
          </span>
          {c.archived_at ? (
            <button type="button" className={`-mr-2 ${textBtn}`} disabled={busy} onClick={() => void run(() => setCategoryArchived(c, false))}>Restore</button>
          ) : (
            <span className="-mr-2"><RowMenu label={c.name} disabled={busy} items={[
              { label: 'Icon', icon: ICONS.icon, onSelect: () => setMode('icon') },
              { label: 'Colour', icon: ICONS.colour, onSelect: () => setMode('colour') },
              { label: 'Rename', icon: ICONS.rename, onSelect: () => { setName(c.name); setMode('rename') } },
              { label: 'Archive', icon: ICONS.archive, onSelect: () => void run(() => setCategoryArchived(c, true)) },
            ]} /></span>
          )}
        </div>
      )}
      {mode === 'icon' ? (
        <div className="mt-2">
          <IconPicker label={`Icon for ${c.name}`} value={categoryIcon(c)} name={c.name} none={false}
            onChange={(icon) => void run(async () => { await setCategoryIcon(c, icon); setMode('view') })} />
        </div>
      ) : null}
      {mode === 'colour' ? (
        <div className="mt-2">
          <ColorPicker label={`Colour for ${c.name}`} value={c.color}
            onChange={(color) => void run(async () => { await recolorCategory(c, color); setMode('view') })} />
        </div>
      ) : null}
      <ErrorText>{error}</ErrorText>
    </li>
  )
}
