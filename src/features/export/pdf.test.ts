import { describe, expect, it } from 'vitest'
import regular from './fonts/PlusJakartaSans-400Regular.ttf?inline'
import semibold from './fonts/PlusJakartaSans-600SemiBold.ttf?inline'
import { buildReport, pdfFileName, rangeWithYear } from './pdf'
import { dashboardReport, type ReportSource } from '../../domain/report'

const rules = [{ effectiveFrom: '2026-01-01', paydayDay: 25, toFriday: true }]
const input = (id: string, amount: number) => ({ id, firstPeriodStart: '2026-10-23', endRule: 'carry' as const, rules, amounts: [{ period_start: '2026-10-23', amount, scope: 'onward' as const }], transactions: [], carries: [] })
const txs = [
  { id: '1', budget_id: 'g', type: 'expense' as const, category_id: 'food', amount: 600_000, date: '2026-12-01', note: null, created_by: 'a' },
  { id: '2', budget_id: 'f', type: 'expense' as const, category_id: 'fun', amount: 900_000, date: '2026-12-02', note: null, created_by: 'a' },
]
const src: ReportSource = {
  budgets: [
    { id: 'g', name: 'Groceries', archivedAt: null, shared: true, categoryId: 'needs', input: { ...input('g', 2_000_000), transactions: [txs[0]] } },
    { id: 'f', name: 'Fun', archivedAt: null, shared: false, categoryId: 'wants', input: { ...input('f', 500_000), transactions: [txs[1]] } },
  ],
  transactions: txs,
  categories: [
    { id: 'food', name: 'Food', type: 'expense', archived_at: null },
    { id: 'fun', name: 'Going out', type: 'expense', archived_at: '2026-12-05T00:00:00Z' },
    { id: 'needs', name: 'Needs', type: 'budget', archived_at: null },
    { id: 'wants', name: 'Wants', type: 'budget', archived_at: null },
  ],
  memberName: () => 'Ana',
}
const report = dashboardReport(src, 'all', '2026-12-14', 0)
const meta = { filterName: 'All budgets', generatedOn: '2026-12-14', user: 'Ana', leftOut: ['Rent'] }
const b64 = (dataUrl: string) => dataUrl.slice(dataUrl.indexOf(',') + 1)

describe('buildReport', () => {
  it('draws the aggregate report on one A4 page', () => {
    const doc = buildReport(report, meta)
    expect(doc.getNumberOfPages()).toBe(1)
    const size = doc.internal.pageSize
    expect([Math.round(size.getWidth()), Math.round(size.getHeight())]).toEqual([210, 297])
    const text = doc.output()
    for (const s of ['25 Nov', '24 Dec 2026', 'All budgets', 'Generated 14 Dec 2026 by Ana', 'Left out because you cannot export them: Rent.',
      'Budgets', 'Groceries', 'Spend by expense category', 'Going out \\(removed\\)', 'Budget vs actual', 'By budget category',
      'Wants', 'Amounts in IDR', 'Page 1 of 1']) {
      expect(text).toContain(s)
    }
  })

  it('embeds Plus Jakarta Sans when the fonts are given', () => {
    const doc = buildReport(report, meta, { regular: b64(regular), semibold: b64(semibold) })
    expect(doc.getFontList().PlusJakartaSans).toEqual(['normal', 'bold'])
    expect(doc.output()).toContain('/FontFile2')
  })

  it('formats dates and file names', () => {
    expect(rangeWithYear('2026-11-25', '2026-12-24')).toBe('25 Nov – 24 Dec 2026')
    expect(rangeWithYear('2026-12-24', '2027-01-24')).toBe('24 Dec 2026 – 24 Jan 2027')
    expect(pdfFileName('2026-11-25', '2026-12-24')).toBe('pocked_2026-11-25_2026-12-24.pdf')
  })
})
