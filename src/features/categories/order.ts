// Reordering a category list (FR-3.4): swap a category with its neighbour, then number the
// whole list 0, 1, 2 … so equal or sparse sort values never leave the order ambiguous.
type Sortable = { id: string; sort: number }

/** Rows whose sort changes when `id` moves one place up (-1) or down (+1); empty at either end. */
export function moveInList<T extends Sortable>(list: T[], id: string, dir: -1 | 1): T[] {
  const i = list.findIndex((c) => c.id === id)
  const j = i + dir
  if (i < 0 || j < 0 || j >= list.length) return []
  const next = [...list]
  ;[next[i], next[j]] = [next[j], next[i]]
  return next.flatMap((c, k) => (c.sort === k ? [] : [{ ...c, sort: k }]))
}

/** An archived category with the same name (ignoring case and spaces), offered instead of a duplicate (FR-3.7). */
export function archivedNamed<T extends { name: string; archived_at: string | null }>(list: T[], name: string): T | undefined {
  const n = name.trim().toLocaleLowerCase()
  return list.find((c) => c.archived_at && c.name.trim().toLocaleLowerCase() === n)
}

export function activeNamed<T extends { name: string; archived_at: string | null }>(list: T[], name: string): T | undefined {
  const n = name.trim().toLocaleLowerCase()
  return list.find((c) => !c.archived_at && c.name.trim().toLocaleLowerCase() === n)
}

/** Rows whose sort changes when the row at `from` is dragged to `to`; empty when nothing moves. */
export function reorderList<T extends Sortable>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return []
  const next = [...list]
  const [moved] = next.splice(from, 1)
  next.splice(to, 0, moved)
  return next.flatMap((c, k) => (c.sort === k ? [] : [{ ...c, sort: k }]))
}
