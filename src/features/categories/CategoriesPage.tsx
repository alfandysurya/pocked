import { useState, type FormEvent } from 'react'
import { Navigate, useParams } from 'react-router-dom'
import { Card } from '../../ui/Card'
import { PillButton } from '../../ui/PillButton'
import { ErrorText, PageHeader, TextInput, useAction } from '../../ui/forms'
import { categoriesOf, useLedger } from '../../data/hooks'
import type { Category, CategoryType } from '../../data/types'
import { addCategory, renameCategory, setCategoryArchived } from './actions'

const TITLES: Record<CategoryType, string> = { budget: 'Budget categories', expense: 'Expense categories', topup: 'Top-up categories' }

/** One of the user's three lists: add, rename, archive, restore (FR-3.x). */
export default function CategoriesPage() {
  const { type } = useParams()
  const l = useLedger()
  const [name, setName] = useState('')
  const { busy, error, run } = useAction()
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
    void run(async () => { await addCategory(me, type, n, (active.at(-1)?.sort ?? 0) + 1); setName('') })
  }
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={TITLES[type]} />
      <p className="text-sm text-muted">Shared budgets use their owner's lists. Archived categories stay on old records.</p>
      <Card>
        <ul className="divide-y divide-border">{active.map((c) => <CategoryRow key={c.id} c={c} />)}</ul>
        <form onSubmit={submit} className="mt-3 flex gap-2">
          <TextInput aria-label="New category name" maxLength={40} placeholder="New category" value={name} onChange={(e) => setName(e.target.value)} />
          <PillButton type="submit" disabled={busy || !name.trim()}>Add</PillButton>
        </form>
        <div className="mt-2"><ErrorText>{error}</ErrorText></div>
      </Card>
      {archived.length ? (
        <Card>
          <h2 className="font-semibold">Archived</h2>
          <ul className="mt-1 divide-y divide-border">{archived.map((c) => <CategoryRow key={c.id} c={c} />)}</ul>
        </Card>
      ) : null}
    </div>
  )
}

function CategoryRow({ c }: { c: Category }) {
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(c.name)
  const { busy, error, run } = useAction()
  return (
    <li className="py-2">
      {editing ? (
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void run(async () => { await renameCategory(c, name); setEditing(false) }) }}>
          <TextInput aria-label={`Rename ${c.name}`} maxLength={40} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          <PillButton type="submit" disabled={busy || !name.trim()}>Save</PillButton>
        </form>
      ) : (
        <div className="flex items-center justify-between gap-3">
          <span className={c.archived_at ? 'text-muted' : 'font-medium'}>{c.name}</span>
          <span className="flex gap-1">
            {!c.archived_at ? <PillButton variant="ghost" className="min-h-10 px-3 text-sm" onClick={() => setEditing(true)}>Rename</PillButton> : null}
            <PillButton variant="ghost" className="min-h-10 px-3 text-sm" disabled={busy}
              onClick={() => void run(() => setCategoryArchived(c, !c.archived_at))}>{c.archived_at ? 'Restore' : 'Archive'}</PillButton>
          </span>
        </div>
      )}
      <ErrorText>{error}</ErrorText>
    </li>
  )
}
