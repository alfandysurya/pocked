import { expect, it } from 'vitest'
import type { Category, Transaction } from '../../data/types'
import { byUse } from './categoryOrder'

const cats = ['food', 'bills', 'coffee', 'gifts'].map((id) => ({ id }) as Category)
const tx = (category_id: string | null, date = '2026-12-10') => ({ category_id, date }) as Transaction

it('puts the most used categories first and keeps the list order for ties', () => {
  const txs = [tx('coffee'), tx('coffee'), tx('bills'), tx('food'), tx(null)]
  expect(byUse(cats, txs, '2026-10-01').map((c) => c.id)).toEqual(['coffee', 'food', 'bills', 'gifts'])
})

it('ignores records older than the window', () => {
  expect(byUse(cats, [tx('gifts', '2026-01-01')], '2026-10-01').map((c) => c.id)).toEqual(['food', 'bills', 'coffee', 'gifts'])
})
