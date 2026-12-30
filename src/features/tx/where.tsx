// Which budget and category an expense, top-up or subscription belongs to: the picks and their fields.
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { PillButton } from '../../ui/PillButton'
import { ChipPicker, ErrorText, TextInput, useAction } from '../../ui/forms'
import { Sheet } from '../../ui/Sheet'
import { categoryIcon, suggestIcons } from '../../ui/iconCatalog'
import { addDays } from '../../domain/period'
import { today } from '../../data/session'
import { categoriesOf, type Ledger } from '../../data/hooks'
import type { Budget, Category } from '../../data/types'
import { categoryColor } from '../budgets/parts'
import { addCategory } from '../categories/actions'
import { byUse } from './categoryOrder'

type Kind = 'expense' | 'topup'

/** `old` is the record being edited; `wanted` the budget to start from. */
export function useWhere(l: Ledger, kind: Kind, budgets: Budget[], old: { budget_id: string; category_id: string | null; type?: string } | null, wanted: string | null) {
  const [lastBudget] = useState(() => localStorage.getItem('pocked:lastBudget'))
  const [pickedBudget, setBudgetId] = useState<string | null>(wanted ?? lastBudget)
  // The pick only counts while it is a budget this type may use; otherwise fall back to the first
  const budgetId = budgets.some((b) => b.id === pickedBudget) ? pickedBudget : budgets[0]?.id ?? null
  const owner = l.byId.get(budgetId ?? '')?.owner_id ?? ''
  // Counted once when the form opens, so the chips don't move while it is open
  const [recent] = useState(() => ({ txs: l.transactions, since: addDays(today(), -90) }))
  const cats = byUse(categoriesOf(l, owner, kind), recent.txs, recent.since)
  const [pickedCategory, setCategoryId] = useState<string | null>(old?.category_id ?? null)
  // Valid for the budget owner's list of this type; an archived category stays on its old record
  const keepsOld = old !== null && pickedCategory === old.category_id && old.budget_id === budgetId && (old.type ?? kind) === kind
  const categoryId = pickedCategory && (cats.some((c) => c.id === pickedCategory) || keepsOld) ? pickedCategory : null
  return { kind, budgets, budgetId, setBudgetId, owner, cats, categoryId, setCategoryId, editing: old !== null }
}

export function WhereFields({ l, where: w }: { l: Ledger; where: ReturnType<typeof useWhere> }) {
  const [adding, setAdding] = useState(false)
  const { kind, budgets, cats, categoryId, owner } = w
  return (
    <>
      <div className="flex flex-col gap-1.5">
        <p className="text-sm font-medium">Budget</p>
        {budgets.length ? (
          <ChipPicker label="Budget" value={w.budgetId} onChange={w.setBudgetId} options={budgets.map((b) => ({ value: b.id, label: b.name }))} />
        ) : <p className="text-sm text-muted">You cannot add {kind === 'expense' ? 'expenses' : 'top-ups'} to any budget.</p>}
      </div>
      <div className="flex flex-col gap-1.5">
        <p className="text-sm font-medium">{kind === 'expense' ? 'Expense category' : 'Top-up category'}</p>
        {cats.length || owner === l.me ? (
          <ChipPicker label="Category" value={categoryId} onChange={w.setCategoryId}
            options={[...cats.map((c) => ({ value: c.id, label: c.name, color: categoryColor(l, c), icon: categoryIcon(c) })),
              ...(w.editing && categoryId && !cats.some((c) => c.id === categoryId) ? [{ value: categoryId, label: `${l.categories.find((c) => c.id === categoryId)?.name ?? 'Category'} (removed)` }] : [])]}
            after={owner === l.me ? (
              <button type="button" onClick={() => setAdding(true)} aria-haspopup="dialog"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-dashed border-border px-4 text-sm font-medium text-muted hover:bg-track hover:text-text">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden><path d="M12 5v14M5 12h14" /></svg>
                New
              </button>
            ) : null} />
        ) : <p className="text-sm text-muted">This list is empty.</p>}
      </div>
      {adding ? <NewCategorySheet kind={kind} cats={cats} onClose={() => setAdding(false)}
        onAdd={async (name) => {
          const same = cats.find((c) => c.name.trim().toLowerCase() === name.toLowerCase())
          w.setCategoryId(same ? same.id : await addCategory(owner, kind, name, cats.length))
          setAdding(false)
        }} /> : null}
    </>
  )
}

/** Adds a category to the owner's list without leaving the form; the icon follows the name as it is typed. */
function NewCategorySheet({ kind, cats, onAdd, onClose }: { kind: Kind; cats: Category[]; onAdd: (name: string) => Promise<void>; onClose: () => void }) {
  const [name, setName] = useState('')
  const { busy, error, setError, run } = useAction()
  const icon = suggestIcons(name, 1)[0]?.icon
  const save = (e: FormEvent) => {
    e.preventDefault()
    e.stopPropagation()
    const n = name.trim()
    if (!n) return setError('Enter a name.')
    void run(() => onAdd(n))
  }
  return (
    <Sheet title={kind === 'expense' ? 'New expense category' : 'New top-up category'} onClose={onClose}>
      <form onSubmit={save} className="flex flex-col gap-4">
        <div className="flex items-center gap-3 p-1">
          <span aria-hidden key={icon ?? ''} className="pk-icon-swap grid h-12 w-12 shrink-0 place-items-center rounded-full bg-track text-2xl">
            {icon ?? <span className="text-base font-semibold text-muted">{name.trim().slice(0, 1).toUpperCase() || '?'}</span>}
          </span>
          <TextInput aria-label="Category name" autoFocus maxLength={40} value={name} onChange={(e) => setName(e.target.value)}
            placeholder={kind === 'expense' ? 'Coffee' : 'Freelance'} className="min-w-0 flex-1" />
        </div>
        <ErrorText>{error}</ErrorText>
        <PillButton type="submit" block disabled={busy || !name.trim()}>{busy ? 'Adding…' : 'Add category'}</PillButton>
        <Link to={`/settings/categories/${kind}`} className="text-center text-sm font-medium text-muted hover:text-text">Manage categories ({cats.length})</Link>
      </form>
    </Sheet>
  )
}
