// CSV export (FR-6.1, TSD "Export > CSV"). Built in the browser, no library.
import { categoryLabel, type DashboardReport, type ReportCategory, type ReportSource } from '../../domain/report'

export const CSV_HEADER = ['date', 'type', 'budget', 'category', 'amount_idr', 'note', 'logged_by', 'created_at'] as const
const BOM = '﻿'

/** Blocks spreadsheet formula injection: a text cell starting with =, +, -, @ (or tab/CR) gets a leading '. */
export const guard = (s: string) => (/^[=+\-@\t\r]/.test(s) ? `'${s}` : s)

const quote = (v: string | number) => {
  const s = String(v)
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** RFC 4180: comma-separated, CRLF rows, quotes around cells with , " or line breaks; UTF-8 BOM first. */
export function toCsv(rows: (string | number)[][]): string {
  return BOM + rows.map((r) => r.map(quote).join(',')).join('\r\n') + '\r\n'
}

/** "2026-11-25T02:14:09Z" */
const isoSeconds = (s: string | undefined) => (s ? new Date(s).toISOString().replace(/\.\d{3}Z$/, 'Z') : '')

/** One row per transaction in the report, oldest first, with the TSD's columns. */
export function csvRows(report: DashboardReport, src: Pick<ReportSource, 'categories' | 'memberName'>): (string | number)[][] {
  const cats = new Map<string, ReportCategory>(src.categories.map((c) => [c.id, c]))
  const budgets = new Map(report.budgets.map((b) => [b.id, b.label]))
  return [
    [...CSV_HEADER],
    ...report.transactions.map((t) => [
      t.date, t.type, guard(budgets.get(t.budget_id) ?? ''), guard(categoryLabel(cats, t.category_id)), t.amount,
      guard(t.note ?? ''), guard(src.memberName(t.created_by)), isoSeconds(t.created_at),
    ]),
  ]
}

export const csvFileName = (start: string, end: string) => `pocked_${start}_${end}.csv`

/** Saves a file: navigator.share on iOS home-screen apps (downloads are unreliable there), else <a download>. */
export async function saveFile(blob: Blob, name: string): Promise<void> {
  const nav = navigator as Navigator & { standalone?: boolean }
  const iosStandalone = nav.standalone === true
  if (iosStandalone && typeof File !== 'undefined' && nav.canShare) {
    const file = new File([blob], name, { type: blob.type })
    if (nav.canShare({ files: [file] })) {
      try { await nav.share({ files: [file], title: name }); return } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') return
      }
    }
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export function downloadCsv(report: DashboardReport, src: Pick<ReportSource, 'categories' | 'memberName'>): Promise<void> {
  if (!report.span) return Promise.resolve()
  const blob = new Blob([toCsv(csvRows(report, src))], { type: 'text/csv;charset=utf-8' })
  return saveFile(blob, csvFileName(report.span.start, report.span.end))
}
