// Makes the Excel and PDF files. Browser code. The libraries and the PDF font are loaded only when a file is made.
import { addDays, nice, today } from './dates.js'
import { areaBalance } from './balance.js'
import { monthReport, sheets, type Sheet } from './exportData.js'
import { compare, insights, periodRange, prevRange } from './insights.js'
import type { Range } from './finance.js'
import { netWorth, monthlySeries } from './networth.js'
import { niceTime } from './schedule.js'
import type { State } from './types.js'

export function currencySymbol(currency: string): string {
  try {
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency }).formatToParts(0).find((p) => p.type === 'currency')?.value ?? currency
  } catch { return currency }
}

const toDate = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)) }

/** Sheet data in the shape write-excel-file takes. Pure, so it can be tested in Node. */
export function excelSheets(list: Sheet[], currency: string) {
  const sym = currencySymbol(currency)
  return list.map((s) => ({
    sheet: s.name.slice(0, 31),
    stickyRowsCount: 1,
    columns: s.columns.map((c) => ({ width: c.width })),
    data: [
      s.columns.map((c) => ({ value: c.type === 'money' ? `${c.header} (${sym})` : c.header, fontWeight: 'bold' as const })),
      ...s.rows.map((r) => s.columns.map((c) => {
        const v = r[c.key]
        if (v === null || v === undefined || v === '') return null
        if (c.type === 'date' && typeof v === 'string') return { value: toDate(v), format: 'dd mmm yyyy' }
        if (c.type === 'money' && typeof v === 'number') return { value: v, format: '#,##0.00' }
        if (typeof v === 'number') return { value: v }
        return { value: String(v) }
      })),
    ],
  }))
}

export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.style.display = 'none'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

export async function downloadExcel(st: State, range?: Range): Promise<void> {
  const list = sheets(st, range)
  if (!list.length) throw new Error('There is nothing to export yet.')
  const { default: writeXlsxFile } = await import('write-excel-file/universal-single-thread')
  // the library's sheet types are strict about cell shapes; the data above follows them
  const blob = await writeXlsxFile(excelSheets(list, st.settings.currency) as never).toBlob()
  saveBlob(blob, `remember-${today()}.xlsx`)
}

/* ---------- PDF ---------- */

export type PdfKind = 'month' | 'tasks' | 'networth' | 'insights'
/** period and key ('YYYY-MM' or 'YYYY') are for the 'insights' kind */
export interface PdfOptions { month?: string; period?: 'month' | 'year'; key?: string }

const b64 = (dataUrl: string) => dataUrl.slice(dataUrl.indexOf(',') + 1)

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const monthName = (m: string) => `${MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`

/** Builds the PDF. Split from the download so it can be tested in Node. */
export async function buildPdf(st: State, kind: PdfKind, opts: PdfOptions = {}): Promise<{ blob: Blob; file: string }> {
  const [{ jsPDF }, { autoTable }, regular, bold] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
    import('../assets/pdf/Inter-Regular.ttf?inline'),
    import('../assets/pdf/Inter-Bold.ttf?inline'),
  ])
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' })
  doc.addFileToVFS('Inter-Regular.ttf', b64(regular.default))
  doc.addFileToVFS('Inter-Bold.ttf', b64(bold.default))
  doc.addFont('Inter-Regular.ttf', 'Inter', 'normal')
  doc.addFont('Inter-Bold.ttf', 'Inter', 'bold')
  const ref = today()
  const cur = st.settings.currency
  const fmt = (n: number) => {
    try { return new Intl.NumberFormat('en-IN', { style: 'currency', currency: cur, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n) } catch { return `${cur} ${n.toFixed(2)}` }
  }
  const W = 210, M = 15
  let y = M
  const font = (style: 'normal' | 'bold', size: number) => { doc.setFont('Inter', style); doc.setFontSize(size); doc.setTextColor(0) }
  const need = (h: number) => { if (y + h > 297 - 20) { doc.addPage(); y = M } }
  const title = (t: string, sub: string) => {
    font('bold', 20); doc.text(t, M, y + 6); y += 10
    font('normal', 10); doc.setTextColor(90); doc.text(sub, M, y + 2); y += 9
  }
  const heading = (t: string) => { need(24); font('bold', 12); doc.text(t, M, y + 4); y += 7 }
  const table = (head: string[], body: (string | number)[][], right: number[] = [], extra: Record<string, unknown> = {}) => {
    need(20)
    autoTable(doc, {
      startY: y, head: [head], body, theme: 'plain', margin: { left: M, right: M, bottom: 20 },
      styles: { font: 'Inter', fontSize: 9, textColor: 0, cellPadding: { top: 1.6, bottom: 1.6, left: 1.5, right: 1.5 }, lineWidth: 0 },
      headStyles: { fontStyle: 'bold', lineWidth: { bottom: 0.3 }, lineColor: 0 },
      bodyStyles: { lineWidth: { bottom: 0.1 }, lineColor: 200 },
      columnStyles: Object.fromEntries(right.map((i) => [i, { halign: 'right' }])),
      didParseCell: (d: { section: string; column: { index: number }; cell: { styles: { halign: string } } }) => { if (d.section !== 'body' && right.includes(d.column.index)) d.cell.styles.halign = 'right' },
      ...extra,
    })
    y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 10) + 6
  }

  let file = `remember-${kind}-${ref}.pdf`
  if (kind === 'month') {
    const month = opts.month ?? ref.slice(0, 7)
    const r = monthReport(st, month, ref)
    file = `remember-month-${month}.pdf`
    title(`Month report: ${monthName(month)}`, `Made on ${nice(ref, true)}`)
    table(['Summary', 'Amount'], [
      ['Income', fmt(r.income)], ['Spent', fmt(r.spent)], ['Saved', fmt(r.income - r.spent)],
      ...(r.netWorth !== undefined ? [['Net worth', fmt(r.netWorth)]] : []),
    ], [1])
    heading('Spending by category')
    if (!r.byCategory.length) { font('normal', 10); doc.text('No spending this month.', M, y + 4); y += 10 }
    const top = r.byCategory[0]?.amount || 1
    const barX = M + 48, barW = W - M - 38 - barX
    for (const c of r.byCategory) {
      need(8)
      font('normal', 9); doc.text(c.name.slice(0, 26), M, y + 4)
      doc.setFillColor(0, 0, 0); doc.rect(barX, y + 1.2, Math.max(0.6, (c.amount / top) * barW), 3.4, 'F')
      doc.text(`${fmt(c.amount)}  ${c.pct}%`, W - M, y + 4, { align: 'right' })
      y += 7
    }
    y += 4
    if (r.budgets.length) { heading('Budgets'); table(['Budget', 'Limit', 'Spent', 'Left', 'Used'], r.budgets.map((b) => [b.name, fmt(b.limit), fmt(b.spent), fmt(b.left), `${b.pct}%`]), [1, 2, 3, 4]) }
    if (r.billsPaid.length) { heading('Bills paid'); table(['Bill', 'Date', 'Amount'], r.billsPaid.map((b) => [b.name, nice(b.date, true), fmt(b.amount)]), [2]) }
    if (r.billsDue.length) { heading('Bills still due'); table(['Bill', 'Due', 'Amount'], r.billsDue.map((b) => [b.name, nice(b.date, true), fmt(b.amount)]), [2]) }
    if (r.topExpenses.length) { heading('Biggest expenses'); table(['What', 'Date', 'Amount'], r.topExpenses.map((e) => [e.label, nice(e.date, true), fmt(e.amount)]), [2]) }
  } else if (kind === 'insights') {
    const period = opts.period ?? 'month'
    const key = opts.key ?? (period === 'month' ? ref.slice(0, 7) : ref.slice(0, 4))
    const refDay = period === 'month' ? `${key}-01` : `${key}-01-01`
    const range = periodRange(period, refDay)
    const cur = insights(st, range.from, range.to, ref)
    const pr = prevRange(period, refDay)
    const before = insights(st, pr.from, pr.to, ref)
    const d = compare(cur, before)
    const cmp = before.tasks.done > 0 || before.focusMin > 0 || before.habits.planned > 0
    file = `remember-review-${key}.pdf`
    title(`Your ${range.label} in review`, `Made on ${nice(ref, true)}`)
    const hrs = (min: number) => `${Math.round(min / 6) / 10} h`
    const sg = (n: number, u = '') => (n === 0 ? 'Same as before' : `${n > 0 ? '+' : '-'}${Math.abs(n)}${u} vs before`)
    const t = cur.tasks
    const tiles: [string, string, string][] = [
      ['Tasks done', String(t.done), cmp ? sg(d.done) : ''],
      ['On time', t.done ? `${Math.round((t.onTime / t.done) * 100)}%` : '-', cmp && t.done && before.tasks.done ? sg(d.onTimePct, ' pts') : ''],
      ['Postponed', String(t.postponed), cmp ? sg(d.postponed) : ''],
      ['Habits', cur.habits.planned ? `${Math.round(cur.habits.rate * 100)}%` : '-', cmp && cur.habits.planned && before.habits.planned ? sg(d.habitPct, ' pts') : ''],
      ['Goals reached', String(cur.goals.reached), cmp ? sg(d.goalsReached) : ''],
      ['Focus', hrs(cur.focusMin), cmp && (cur.focusMin || before.focusMin) ? sg(Math.round(d.focusMin / 6) / 10, ' h') : ''],
    ]
    const tw = (W - 2 * M) / 6
    tiles.forEach(([label, value, delta], i) => {
      const x = M + i * tw
      font('normal', 8); doc.setTextColor(90); doc.text(label, x, y + 3)
      font('bold', 15); doc.text(value, x, y + 10)
      font('normal', 7); doc.setTextColor(90); doc.text(delta, x, y + 14)
    })
    y += 20
    heading('Time by area')
    if (!cur.timeByArea.length) { font('normal', 10); doc.text('No focus time or timed tasks in this period.', M, y + 4); y += 10 }
    else {
      const total = cur.timeByArea.reduce((a, r) => a + r.minutes, 0) || 1
      table(['Area', 'Hours', 'Share'], cur.timeByArea.map((r) => [r.name, hrs(r.minutes), `${Math.round((r.minutes / total) * 100)}%`]), [1, 2])
    }
    heading('Most postponed')
    if (!cur.mostPostponed.length) { font('normal', 10); doc.text('Nothing was postponed in this period.', M, y + 4); y += 10 }
    else table(['Task', 'Times'], cur.mostPostponed.map((m) => [m.title, `${m.count}x`]), [1])
    heading('Routines and estimates')
    font('normal', 10)
    const lines = [
      cur.routines.planned || cur.habits.planned
        ? [cur.routines.planned ? `Repeating tasks: ${Math.round(cur.routines.rate * 100)}% (${cur.routines.done} of ${cur.routines.planned})` : '', cur.habits.planned ? `Habits: ${Math.round(cur.habits.rate * 100)}% (${cur.habits.done} of ${cur.habits.planned})` : ''].filter(Boolean).join('   ')
        : 'No repeating tasks or habits in this period.',
      cur.estimates.count >= 5 ? `You take about ${cur.estimates.ratio}x your estimate (from ${cur.estimates.count} tasks).` : `Not enough timed tasks to compare estimates (${cur.estimates.count} so far, 5 needed).`,
    ]
    for (const l of lines) { doc.text(l, M, y + 4); y += 6 }
    y += 3
    heading('Life balance')
    const bal = areaBalance(st, ref)
    if (!bal.length) { font('normal', 10); doc.text('No life areas yet.', M, y + 4); y += 10 }
    else table(['Area', 'Score', 'Last activity'], bal.map((b) => [b.name, b.score === null ? 'Nothing planned' : String(b.score), b.lastActivity ? nice(b.lastActivity, true) : '-']), [1])
  } else if (kind === 'tasks') {
    title('Task list', `Active tasks · ${nice(ref, true)}`)
    const cat = new Map(st.categories.map((c) => [c.id, c.name]))
    const end = addDays(ref, 7)
    const groups: [string, typeof st.tasks][] = [['Overdue', []], ['Today', []], ['This week', []], ['Later', []], ['No date', []]]
    const active = st.tasks.filter((t) => t.status === 'active').sort((a, b) => (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9') || (a.dueTime ?? '').localeCompare(b.dueTime ?? ''))
    for (const t of active) groups[!t.dueDate ? 4 : t.dueDate < ref ? 0 : t.dueDate === ref ? 1 : t.dueDate <= end ? 2 : 3][1].push(t)
    if (!active.length) { font('normal', 10); doc.text('No active tasks.', M, y + 4) }
    for (const [name, list] of groups) {
      if (!list.length) continue
      heading(`${name} (${list.length})`)
      table(['', 'Task', 'Due', 'Category', 'Priority'], list.map((t) => ['', t.title, t.dueDate ? `${nice(t.dueDate)}${t.dueTime ? ' ' + niceTime(t.dueTime) : ''}` : '', t.categoryId ? cat.get(t.categoryId) ?? '' : '', t.priority[0].toUpperCase() + t.priority.slice(1)]), [],
        {
          columnStyles: { 0: { cellWidth: 9 }, 2: { cellWidth: 34 }, 3: { cellWidth: 32 }, 4: { cellWidth: 20 } },
          didDrawCell: (d: { section: string; column: { index: number }; cell: { x: number; y: number; height: number } }) => {
            if (d.section === 'body' && d.column.index === 0) { doc.setDrawColor(0); doc.setLineWidth(0.25); doc.rect(d.cell.x + 2, d.cell.y + (d.cell.height - 4) / 2, 4, 4) }
          },
        })
    }
  } else {
    const nw = netWorth(st, ref)
    title('Net worth', `As of ${nice(ref, true)}`)
    font('bold', 22); doc.text(fmt(nw.total), M, y + 8); y += 14
    table(['Part', 'Kind', 'Amount'], nw.rows.map((r) => [r.label, r.kind === 'own' ? 'You own' : 'You owe', fmt(r.amount)]), [2],
      { foot: [['Total owned', '', fmt(nw.assets)], ['Total owed', '', fmt(nw.liabilities)]], footStyles: { fontStyle: 'bold', textColor: 0, fillColor: 255 }, showFoot: 'lastPage' })
    const series = monthlySeries(st, ref, 120).slice().reverse()
    if (series.length) { heading('Month by month'); table(['Month', 'Net worth'], series.map((p) => [monthName(p.month), fmt(p.total)]), [1]) }
  }

  const pages = doc.getNumberOfPages()
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i); font('normal', 8); doc.setTextColor(110)
    doc.text(`Remember · ${nice(ref, true)}`, M, 290)
    doc.text(`Page ${i} of ${pages}`, W - M, 290, { align: 'right' })
  }
  return { blob: doc.output('blob'), file }
}

export async function downloadPdf(st: State, kind: PdfKind, opts: PdfOptions = {}): Promise<void> {
  const { blob, file } = await buildPdf(st, kind, opts)
  saveBlob(blob, file)
}

