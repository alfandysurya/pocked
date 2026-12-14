// PDF export (FR-6.2, TSD "Export > PDF"): one A4 portrait aggregate report, no line items.
// This module (with jspdf and jspdf-autotable) is only ever loaded through import() on first export.
// The chart is drawn with vector calls from the same DashboardReport the dashboard renders.
import { jsPDF } from 'jspdf'
import { autoTable, type CellHookData } from 'jspdf-autotable'
import regularUrl from './fonts/PlusJakartaSans-400Regular.ttf?url'
import semiboldUrl from './fonts/PlusJakartaSans-600SemiBold.ttf?url'
import { formatIdr } from '../../domain/money'
import { formatShare as pct, type DashboardReport } from '../../domain/report'
import type { Ymd } from '../../domain/period'

export type ReportMeta = {
  /** "All budgets", "Groceries" … */
  filterName: string
  generatedOn: Ymd
  user: string
  /** Budgets the user may not export, left out of the report. */
  leftOut: string[]
}
/** Base64 TTF data; without it the report falls back to Helvetica. */
export type ReportFonts = { regular: string; semibold: string }

const C = {
  text: '#161616', muted: '#6F6F69', border: '#E7E7E2', track: '#EDEDE8', lime: '#A3D14A',
  danger: '#E5484D', dangerText: '#C62F35', canvas: '#F2F2EF',
}
const PAGE_W = 210
const PAGE_H = 297
const M = 16
const W = PAGE_W - 2 * M

const fmtDay = (d: Ymd, year: boolean) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' })
  .format(new Date(d + 'T00:00:00Z'))

/** "25 Nov – 24 Dec 2026", or with both years when they differ. */
export function rangeWithYear(start: Ymd, end: Ymd): string {
  return start.slice(0, 4) === end.slice(0, 4) ? `${fmtDay(start, false)} – ${fmtDay(end, true)}` : `${fmtDay(start, true)} – ${fmtDay(end, true)}`
}

function bufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf)
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

/** Fetches the Latin-subset Plus Jakarta Sans TTFs (precached by the service worker). */
export async function loadFonts(): Promise<ReportFonts | undefined> {
  try {
    const [regular, semibold] = await Promise.all([regularUrl, semiboldUrl].map(async (u) => bufferToBase64(await (await fetch(u)).arrayBuffer())))
    return { regular, semibold }
  } catch {
    return undefined
  }
}

/** Builds the report. Tests call this directly. */
export function buildReport(report: DashboardReport, meta: ReportMeta, fonts?: ReportFonts): jsPDF {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' })
  let font = 'helvetica'
  if (fonts) {
    doc.addFileToVFS('PlusJakartaSans-Regular.ttf', fonts.regular)
    doc.addFont('PlusJakartaSans-Regular.ttf', 'PlusJakartaSans', 'normal')
    doc.addFileToVFS('PlusJakartaSans-SemiBold.ttf', fonts.semibold)
    doc.addFont('PlusJakartaSans-SemiBold.ttf', 'PlusJakartaSans', 'bold')
    font = 'PlusJakartaSans'
  }
  const set = (size: number, style: 'normal' | 'bold' = 'normal', color = C.text) => {
    doc.setFont(font, style); doc.setFontSize(size); doc.setTextColor(color)
  }
  doc.setProperties({ title: `Pockéd report ${report.span ? rangeWithYear(report.span.start, report.span.end) : ''}`, creator: 'Pockéd' })

  // Header
  let y = M + 6
  set(18, 'bold')
  doc.text(`Pockéd · ${report.span ? rangeWithYear(report.span.start, report.span.end) : 'No period'}`, M, y)
  y += 7
  set(10, 'normal', C.muted)
  doc.text(`${meta.filterName}${report.periodsDiffer ? ' · budget periods differ, each budget uses its own dates' : ''}`, M, y)
  y += 5
  doc.text(`Generated ${fmtDay(meta.generatedOn, true)} by ${meta.user}`, M, y)
  if (meta.leftOut.length) {
    y += 5
    const note = doc.splitTextToSize(`Left out because you cannot export them: ${meta.leftOut.join(', ')}.`, W) as string[]
    doc.text(note, M, y)
    y += (note.length - 1) * 4.5
  }
  y += 7

  // Totals
  const t = report.totals
  const tiles: [string, number][] = [['Amount', t.amount], ['Carried in', t.carriedIn], ['Top-ups', t.topups], ['Spent', t.spent], ['Remaining', t.remainder]]
  const tileW = (W - 4 * 3) / 5
  tiles.forEach(([label, value], i) => {
    const x = M + i * (tileW + 3)
    doc.setDrawColor(C.border); doc.setFillColor('#FFFFFF')
    doc.roundedRect(x, y, tileW, 17, 2.5, 2.5, 'FD')
    set(8, 'normal', C.muted)
    doc.text(label, x + 3, y + 6)
    set(10, 'bold', label === 'Remaining' && value < 0 ? C.dangerText : C.text)
    doc.text(formatIdr(value), x + 3, y + 12.5, { maxWidth: tileW - 4 })
  })
  y += 17 + 9

  const heading = (text: string) => {
    if (y > PAGE_H - 40) { doc.addPage(); y = M + 6 }
    set(12, 'bold'); doc.text(text, M, y); y += 3
  }
  const tableBase = {
    margin: { left: M, right: M, bottom: 18 },
    styles: { font, fontSize: 9, textColor: C.text, lineColor: C.border, lineWidth: 0.2, cellPadding: 2 },
    headStyles: { fontStyle: 'bold' as const, fillColor: C.canvas, textColor: C.text },
    footStyles: { fontStyle: 'bold' as const, fillColor: '#FFFFFF', textColor: C.text },
    theme: 'grid' as const,
  }
  const after = () => { y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 9 }
  const right = { halign: 'right' as const }

  // Per budget table
  heading('Budgets')
  autoTable(doc, {
    ...tableBase, startY: y,
    head: [['Budget', 'Amount', 'Carried in', 'Top-ups', 'Spent', 'Remaining']],
    body: report.budgets.map((b) => [
      report.periodsDiffer ? `${b.label}\n${rangeWithYear(b.summary.period.start, b.summary.period.end)}` : b.label,
      formatIdr(b.summary.amount), formatIdr(b.summary.carriedIn), formatIdr(b.summary.topups), formatIdr(b.summary.spent), formatIdr(b.summary.remainder),
    ]),
    foot: report.budgets.length > 1 ? [['Total', formatIdr(t.amount), formatIdr(t.carriedIn), formatIdr(t.topups), formatIdr(t.spent), formatIdr(t.remainder)]] : undefined,
    columnStyles: { 1: right, 2: right, 3: right, 4: right, 5: right },
    didParseCell: (d: CellHookData) => {
      if (d.column.index > 0) d.cell.styles.halign = 'right'
      if (d.column.index === 5 && d.section !== 'head') {
        const v = d.section === 'foot' ? t.remainder : report.budgets[d.row.index]?.summary.remainder
        if (v !== undefined && v < 0) d.cell.styles.textColor = C.dangerText
      }
    },
  })
  after()

  // Spend by expense category
  heading('Spend by expense category')
  autoTable(doc, {
    ...tableBase, startY: y,
    head: [['Category', 'Amount', 'Share']],
    body: report.byExpenseCategory.length
      ? report.byExpenseCategory.map((c) => [c.label, formatIdr(c.amount), pct(c.share)])
      : [['Nothing spent in this period', '', '']],
    columnStyles: { 1: right, 2: right },
    didParseCell: (d: CellHookData) => { if (d.column.index > 0) d.cell.styles.halign = 'right' },
  })
  after()

  // Chart: budget vs actual
  const rowH = 9
  const chartH = 12 + report.budgets.length * rowH + 8
  if (y + chartH > PAGE_H - 20) { doc.addPage(); y = M + 6 }
  heading('Budget vs actual')
  y += 2
  drawLegend(doc, set, y)
  y += 7
  const labelW = 46
  const valueW = 30
  const barX = M + labelW
  const barW = W - labelW - valueW
  const max = Math.max(1, ...report.budgets.map((b) => Math.max(b.summary.available, b.summary.spent)))
  for (const b of report.budgets) {
    const s = b.summary
    set(9, 'normal')
    doc.text(doc.splitTextToSize(b.label, labelW - 3)[0] as string, M, y + 4.2)
    const avail = Math.max(0, s.available)
    const within = Math.min(s.spent, avail)
    const over = Math.max(0, s.spent - avail)
    const bh = 5
    // amount available as a light track
    if (avail > 0) { doc.setFillColor(C.track); doc.roundedRect(barX, y + 0.5, (avail / max) * barW, bh, 1, 1, 'F') }
    // spent within it in lime, overspend after it in red
    if (within > 0) { doc.setFillColor(C.lime); doc.roundedRect(barX, y + 0.5, (within / max) * barW, bh, 1, 1, 'F') }
    if (over > 0) {
      doc.setFillColor(C.danger)
      const x0 = barX + (avail / max) * barW
      doc.roundedRect(x0 + (avail > 0 ? 0.5 : 0), y + 0.5, Math.max(0.6, (over / max) * barW - (avail > 0 ? 0.5 : 0)), bh, 1, 1, 'F')
    }
    const endX = barX + (Math.max(avail, s.spent) / max) * barW + 2
    set(8.5, 'bold', over > 0 ? C.dangerText : C.text)
    doc.text(formatIdr(s.spent), endX, y + 4.2)
    y += rowH
  }
  if (!report.budgets.length) { set(9, 'normal', C.muted); doc.text('No budgets in this selection.', M, y + 4); y += rowH }
  y += 6

  // Grouping by budget category (FR-3.6)
  if (report.byBudgetCategory.length > 1 || report.byBudgetCategory.some((g) => g.id)) {
    heading('By budget category')
    autoTable(doc, {
      ...tableBase, startY: y,
      head: [['Budget category', 'Budgets', 'Available', 'Spent', 'Remaining']],
      body: report.byBudgetCategory.map((g) => [g.label, String(g.budgets), formatIdr(g.available), formatIdr(g.spent), formatIdr(g.remainder)]),
      didParseCell: (d: CellHookData) => {
        if (d.column.index > 0) d.cell.styles.halign = 'right'
        if (d.column.index === 4 && d.section === 'body' && report.byBudgetCategory[d.row.index]?.remainder < 0) d.cell.styles.textColor = C.dangerText
      },
    })
    after()
  }

  // Footer on every page
  const pages = doc.getNumberOfPages()
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i)
    doc.setDrawColor(C.border); doc.setLineWidth(0.2)
    doc.line(M, PAGE_H - 12, PAGE_W - M, PAGE_H - 12)
    set(8, 'normal', C.muted)
    doc.text('Amounts in IDR', M, PAGE_H - 7)
    doc.text(`Page ${i} of ${pages}`, PAGE_W - M, PAGE_H - 7, { align: 'right' })
  }
  return doc
}

function drawLegend(doc: jsPDF, set: (size: number, style?: 'normal' | 'bold', color?: string) => void, y: number) {
  const items: [string, string][] = [[C.track, 'Available (amount, carried in, top-ups)'], [C.lime, 'Spent'], [C.danger, 'Overspent']]
  let x = M
  for (const [color, label] of items) {
    doc.setFillColor(color); doc.roundedRect(x, y - 2.6, 3.2, 3.2, 0.6, 0.6, 'F')
    set(8, 'normal', C.muted)
    doc.text(label, x + 4.6, y)
    x += 4.6 + doc.getTextWidth(label) + 6
  }
}

export const pdfFileName = (start: Ymd, end: Ymd) => `pocked_${start}_${end}.pdf`
