import { newId, push, stamp } from '../../data/sync'
import type { Category, CategoryType } from '../../data/types'
import { suggestIcons } from '../../ui/iconCatalog'

/** New categories get the icon that best suits their name, if one does (change it with Icon). */
export async function addCategory(ownerId: string, type: CategoryType, name: string, sort: number): Promise<string> {
  const row: Category = { id: newId(), owner_id: ownerId, type, name: name.trim(), color: null, icon: suggestIcons(name, 1)[0]?.icon ?? null, sort, archived_at: null, updated_at: stamp() }
  await push([{ table: 'categories', row }])
  return row.id
}

export const renameCategory = (c: Category, name: string) =>
  push([{ table: 'categories', row: { ...c, name: name.trim(), updated_at: stamp() } }])

/** Archived categories stay on old records, shown as "(removed)" (FR-3.7). */
export const setCategoryArchived = (c: Category, archived: boolean) =>
  push([{ table: 'categories', row: { ...c, archived_at: archived ? new Date().toISOString() : null, updated_at: stamp() } }])

export const recolorCategory = (c: Category, color: string) =>
  push([{ table: 'categories', row: { ...c, color, updated_at: stamp() } }])

/** Writes the new sort of every category that moved, in one call. */
export const saveOrder = (rows: Category[]) => {
  const ts = stamp()
  return push(rows.map((row) => ({ table: 'categories' as const, row: { ...row, updated_at: Math.max(ts, row.updated_at + 1) } })))
}

export const setCategoryIcon = (c: Category, icon: string | null) =>
  push([{ table: 'categories', row: { ...c, icon, updated_at: stamp() } }])
