import { describe, expect, it } from 'vitest'
import { csvFileName, csvRows, guard, toCsv } from './csv'
import { dashboardReport, type ReportSource } from '../../domain/report'

describe('toCsv', () => {
  it('starts with a BOM and quotes per RFC 4180', () => {
    const s = toCsv([['a', 'b'], ['x,y', 'say "hi"'], ['two\nlines', 5]])
    expect(s.charCodeAt(0)).toBe(0xfeff)
    expect(s.slice(1)).toBe('a,b\r\n"x,y","say ""hi"""\r\n"two\nlines",5\r\n')
  })
})

describe('guard', () => {
  it('blocks formulas', () => {
    expect(guard('=SUM(A1)')).toBe("'=SUM(A1)")
    expect(guard('+62 812')).toBe("'+62 812")
    expect(guard('-5')).toBe("'-5")
    expect(guard('@cmd')).toBe("'@cmd")
    expect(guard('Lunch')).toBe('Lunch')
  })
})

describe('csvRows', () => {
  const src: ReportSource = {
    budgets: [
      { id: 'h', name: 'Household', archivedAt: null, shared: true, categoryId: null, input: { id: 'h', firstPeriodStart: '2026-11-25', endRule: 'carry', rules: [{ effectiveFrom: '2026-01-01', paydayDay: 25, toFriday: true }], amounts: [], transactions: [], carries: [] } },
      { id: 'x', name: 'Holiday', archivedAt: '2026-12-10T00:00:00Z', shared: false, categoryId: null, input: { id: 'x', firstPeriodStart: '2026-11-25', endRule: 'carry', rules: [{ effectiveFrom: '2026-01-01', paydayDay: 25, toFriday: true }], amounts: [], transactions: [], carries: [] } },
    ],
    transactions: [
      { id: '2', budget_id: 'h', type: 'expense', category_id: 'food', amount: 185000, date: '2026-11-26', note: 'Superindo, weekly', created_by: 'rina', created_at: '2026-11-26T11:02:44.120Z' },
      { id: '1', budget_id: 'h', type: 'topup', category_id: 'pay', amount: 5000000, date: '2026-11-25', note: 'November pay', created_by: 'alf', created_at: '2026-11-25T02:14:09Z' },
      { id: '3', budget_id: 'x', type: 'expense', category_id: 'taxi', amount: 450000, date: '2026-11-27', note: '=HYPERLINK("x")', created_by: 'alf', created_at: '2026-11-27T08:30:00Z' },
      { id: '4', budget_id: 'h', type: 'transfer_out', category_id: null, amount: 1000, date: '2026-11-28', note: null, created_by: 'alf', created_at: '2026-11-28T08:30:00Z' },
    ],
    categories: [
      { id: 'food', name: 'Food', type: 'expense', archived_at: null },
      { id: 'taxi', name: 'Transport', type: 'expense', archived_at: '2026-12-01T00:00:00Z' },
      { id: 'pay', name: 'Salary', type: 'topup', archived_at: null },
    ],
    memberName: (u) => ({ alf: 'Alfandy', rina: 'Rina' })[u] ?? 'Former member',
  }

  it('matches the TSD layout', () => {
    const r = dashboardReport(src, 'all', '2026-12-01', 0)
    expect(toCsv(csvRows(r, src)).slice(1).split('\r\n')).toEqual([
      'date,type,budget,category,amount_idr,note,logged_by,created_at',
      '2026-11-25,topup,Household,Salary,5000000,November pay,Alfandy,2026-11-25T02:14:09Z',
      '2026-11-26,expense,Household,Food,185000,"Superindo, weekly",Rina,2026-11-26T11:02:44Z',
      '2026-11-27,expense,Holiday (archived),Transport (removed),450000,"\'=HYPERLINK(""x"")",Alfandy,2026-11-27T08:30:00Z',
      '2026-11-28,transfer_out,Household,,1000,,Alfandy,2026-11-28T08:30:00Z',
      '',
    ])
  })

  it('names the file after the span', () => expect(csvFileName('2026-11-25', '2026-12-24')).toBe('pocked_2026-11-25_2026-12-24.csv'))
})
