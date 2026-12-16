import { useState } from 'react'
import { addDays, today } from '../lib/dates'
import { downloadExcel, downloadPdf, monthName, type PdfKind } from '../lib/exportFiles'
import type { Range } from '../lib/finance'
import { periodRange } from '../lib/finance'
import { DateInput, Select } from '../inputs'
import { Field, Modal, tell, useApp } from '../ui'

type RangeKey = 'all' | 'month' | 'last3' | 'year' | 'custom'
const RANGES: [RangeKey, string][] = [['all', 'All time'], ['month', 'This month'], ['last3', 'Last 3 months'], ['year', 'This year'], ['custom', 'Custom']]

function rangeFor(k: RangeKey, from?: string, to?: string): Range | undefined {
  const t = today()
  if (k === 'all') return undefined
  if (k === 'month') return periodRange('month', t)
  if (k === 'year') return periodRange('year', t)
  if (k === 'last3') return { from: periodRange('month', addDays(periodRange('month', t).from, -62)).from, to: periodRange('month', t).to }
  return { from: from ?? '0000-01-01', to: to ?? '9999-12-31' }
}

function Busy({ on, children }: { on: boolean; children: string }) {
  return <>{on ? <span className="exp-spin" aria-hidden /> : null}{on ? 'Making the file…' : children}</>
}

export function ExcelModal({ onClose, initial = 'all' }: { onClose: () => void; initial?: RangeKey }) {
  const { state, update, toast } = useApp()
  const [k, setK] = useState<RangeKey>(initial)
  const [from, setFrom] = useState<string | undefined>(addDays(today(), -30))
  const [to, setTo] = useState<string | undefined>(today())
  const [busy, setBusy] = useState(false)
  const go = async () => {
    setBusy(true)
    try {
      await downloadExcel(state, rangeFor(k, from, to))
      update((d) => { d.settings.lastExport = today() })
      toast('Excel file made')
      onClose()
    } catch (err) {
      void tell('Could not make the Excel file', (err as Error).message || 'Please try again.')
    } finally { setBusy(false) }
  }
  return (
    <Modal title="Download Excel" onClose={onClose} footer={<>
      <button className="btn ghost" onClick={onClose}>Cancel</button>
      <button className="btn primary" disabled={busy || (k === 'custom' && (!from || !to || from > to))} onClick={go}><Busy on={busy}>Download</Busy></button>
    </>}>
      <p className="muted">Money sheets use the dates you choose. Other sheets always include everything.</p>
      <div className="exp-chips" role="group" aria-label="Dates to include">
        {RANGES.map(([id, label]) => <button key={id} className={k === id ? 'exp-chip on' : 'exp-chip'} aria-pressed={k === id} onClick={() => setK(id)}>{label}</button>)}
      </div>
      {k === 'custom' && (
        <div className="grid2">
          <Field label="From"><DateInput value={from} onChange={setFrom} label="From date" /></Field>
          <Field label="To"><DateInput value={to} onChange={setTo} label="To date" /></Field>
        </div>
      )}
    </Modal>
  )
}

const KINDS: [PdfKind, string][] = [['month', 'Month report'], ['tasks', 'Task list'], ['networth', 'Net worth']]

export function PdfModal({ onClose, initial = 'month' }: { onClose: () => void; initial?: PdfKind }) {
  const { state, update, toast } = useApp()
  const now = today()
  const [kind, setKind] = useState<PdfKind>(initial)
  const [year, setYear] = useState(Number(now.slice(0, 4)))
  const [mon, setMon] = useState(Number(now.slice(5, 7)))
  const [busy, setBusy] = useState(false)
  const thisYear = Number(now.slice(0, 4))
  const month = `${year}-${String(mon).padStart(2, '0')}`
  const go = async () => {
    setBusy(true)
    try {
      await downloadPdf(state, kind, { month })
      update((d) => { d.settings.lastExport = today() })
      toast('PDF made')
      onClose()
    } catch (err) {
      void tell('Could not make the PDF', (err as Error).message || 'Please try again.')
    } finally { setBusy(false) }
  }
  return (
    <Modal title="Download PDF report" onClose={onClose} footer={<>
      <button className="btn ghost" onClick={onClose}>Cancel</button>
      <button className="btn primary" disabled={busy} onClick={go}><Busy on={busy}>Download</Busy></button>
    </>}>
      <div className="exp-chips" role="group" aria-label="Report type">
        {KINDS.map(([id, label]) => <button key={id} className={kind === id ? 'exp-chip on' : 'exp-chip'} aria-pressed={kind === id} onClick={() => setKind(id)}>{label}</button>)}
      </div>
      {kind === 'month' && (
        <div className="grid2">
          <Field label="Month">
            <Select value={String(mon)} onChange={(e) => setMon(Number(e.target.value))} aria-label="Month">
              {Array.from({ length: 12 }, (_, i) => <option key={i} value={String(i + 1)}>{monthName(`2000-${String(i + 1).padStart(2, '0')}`).split(' ')[0]}</option>)}
            </Select>
          </Field>
          <Field label="Year">
            <Select value={String(year)} onChange={(e) => setYear(Number(e.target.value))} aria-label="Year">
              {Array.from({ length: 8 }, (_, i) => thisYear - i).map((y) => <option key={y} value={String(y)}>{y}</option>)}
            </Select>
          </Field>
        </div>
      )}
    </Modal>
  )
}
