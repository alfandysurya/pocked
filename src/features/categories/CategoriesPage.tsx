import { useState, type FormEvent } from 'react'
import { Navigate, useParams } from 'react-router-dom'
import { Card } from '../../ui/Card'
import { PillButton } from '../../ui/PillButton'
import { ErrorText, PageHeader, TextInput, useAction } from '../../ui/forms'
import { ColorPicker, IconPicker } from '../../ui/palette'
import { categoriesOf, useLedger, type Ledger } from '../../data/hooks'
import type { Category, CategoryType } from '../../data/types'
import { categoryColor } from '../budgets/parts'
import { addCategory, recolorCategory, renameCategory, saveOrder, setCategoryArchived, setCategoryIcon } from './actions'
import { activeNamed, archivedNamed, moveInList } from './order'

const TITLES: Record<CategoryType, string> = { budget: 'Budget categories', expense: 'Expense categories', topup: 'Top-up categories' }

/** One of the user's three lists: add, rename, recolour, reorder, archive, restore (FR-3.x). */
export default function CategoriesPage() {
  const { type } = useParams()
  const l = useLedger()
  const [name, setName] = useState('')
  const [restore, setRestore] = useState<Category | null>(null)
  const { busy, error, setError, run } = useAction()
  if (type !== 'budget' && type !== 'expense' && type !== 'topup') return <Navigate to="/settings" replace />
  if (!l || !l.me) return <p className="text-muted">Loading…</p>
  const me = l.me
  const list = categoriesOf(l, me, type, true)
  const active = list.filter((c) => !c.archived_at)
  const archived = list.filter((c) => c.archived_at)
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
  const move = (c: Category, dir: -1 | 1) => {
    const changed = moveInList(active, c.id, dir)
    if (changed.length) void run(() => saveOrder(changed))
  }
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={TITLES[type]} />
      <p className="text-sm text-muted">Shared budgets use their owner's lists. Archived categories stay on old records.</p>
      <Card>
        <ul className="divide-y divide-border">
          {active.map((c, i) => (
            <CategoryRow key={c.id} l={l} c={c} onUp={i > 0 ? () => move(c, -1) : undefined} onDown={i < active.length - 1 ? () => move(c, 1) : undefined} moving={busy} />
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

const arrow = (d: string) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>
)

function CategoryRow({ l, c, onUp, onDown, moving }: { l: Ledger; c: Category; onUp?: () => void; onDown?: () => void; moving?: boolean }) {
  const [mode, setMode] = useState<'view' | 'rename' | 'colour' | 'icon'>('view')
  const [name, setName] = useState(c.name)
  const { busy, error, run } = useAction()
  const textBtn = 'min-h-11 rounded-full px-2.5 text-sm font-semibold hover:bg-track disabled:text-muted'
  const iconBtn = 'grid h-11 w-11 place-items-center rounded-full hover:bg-track disabled:opacity-30'
  return (
    <li className="py-2">
      {mode === 'rename' ? (
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void run(async () => { await renameCategory(c, name); setMode('view') }) }}>
          <TextInput aria-label={`Rename ${c.name}`} maxLength={40} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          <PillButton type="submit" disabled={busy || !name.trim()}>Save</PillButton>
        </form>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-x-2">
          <span className="flex min-w-0 items-center gap-3">
            {c.icon
              ? <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-base" style={{ background: categoryColor(l, c) }}>{c.icon}</span>
              : <span aria-hidden className="mx-2 h-4 w-4 shrink-0 rounded-full border border-black/10" style={{ background: categoryColor(l, c) }} />}
            <span className={`truncate ${c.archived_at ? 'text-muted' : 'font-medium'}`}>{c.name}</span>
          </span>
          <span className="-mr-2 flex flex-wrap items-center">
            {!c.archived_at ? (
              <>
                <button type="button" className={iconBtn} aria-label={`Move ${c.name} up`} disabled={!onUp || moving} onClick={onUp}>{arrow('M12 19V5M5 12l7-7 7 7')}</button>
                <button type="button" className={iconBtn} aria-label={`Move ${c.name} down`} disabled={!onDown || moving} onClick={onDown}>{arrow('M12 5v14M19 12l-7 7-7-7')}</button>
                <button type="button" className={textBtn} aria-expanded={mode === 'icon'} onClick={() => setMode(mode === 'icon' ? 'view' : 'icon')}>Icon</button>
                <button type="button" className={textBtn} aria-expanded={mode === 'colour'} onClick={() => setMode(mode === 'colour' ? 'view' : 'colour')}>Colour</button>
                <button type="button" className={textBtn} onClick={() => setMode('rename')}>Rename</button>
              </>
            ) : null}
            <button type="button" className={textBtn} disabled={busy}
              onClick={() => void run(() => setCategoryArchived(c, !c.archived_at))}>{c.archived_at ? 'Restore' : 'Archive'}</button>
          </span>
        </div>
      )}
      {mode === 'icon' ? (
        <div className="mt-2">
          <IconPicker label={`Icon for ${c.name}`} value={c.icon} name={c.name}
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
