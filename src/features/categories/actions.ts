import { newId, push, stamp } from '../../data/sync'
import type { Category, CategoryType } from '../../data/types'

export async function addCategory(ownerId: string, type: CategoryType, name: string, sort: number): Promise<string> {
  const row: Category = { id: newId(), owner_id: ownerId, type, name: name.trim(), color: null, icon: null, sort, archived_at: null, updated_at: stamp() }
  await push([{ table: 'categories', row }])
  return row.id
}

export const renameCategory = (c: Category, name: string) =>
  push([{ table: 'categories', row: { ...c, name: name.trim(), updated_at: stamp() } }])

/** Archived categories stay on old records, shown as "(removed)" (FR-3.7). */
export const setCategoryArchived = (c: Category, archived: boolean) =>
  push([{ table: 'categories', row: { ...c, archived_at: archived ? new Date().toISOString() : null, updated_at: stamp() } }])
