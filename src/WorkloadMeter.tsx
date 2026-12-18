import { useMemo } from 'react'
import { today } from './lib/dates'
import { hoursText, workload } from './lib/workload'
import { LineIcon, useApp } from './ui'
import './WorkloadMeter.css'

/** One compact line: planned vs free time for the next 7 days, with a way to spread the load. */
export function WorkloadMeter({ asRow }: { asRow?: boolean } = {}) {
  const { state, open } = useApp()
  const ref = today()
  const w = useMemo(() => { const n = new Date(); return workload(state, ref, 7, n.getHours() * 60 + n.getMinutes()) }, [state, ref])
  if (w.plannedMin <= 0) return null
  const pct = Math.min(100, Math.round((w.plannedMin / (w.plannedMin + w.freeMin)) * 100))
  const over = w.overBy > 0
  return (
    <section className={(over ? 'wl wl-over' : 'wl') + (asRow ? ' wl-row row' : '')} aria-label="Workload">
      <span className="wl-text">{over ? `Next 7 days: ${hoursText(w.overBy)} more than your free time` : `Next 7 days: ${hoursText(w.plannedMin)} planned, ${hoursText(w.freeMin)} free`}</span>
      <button className="btn ghost sm" onClick={() => open?.({ kind: 'autoplan' })}><LineIcon name="wand" size={16} /> Spread it</button>
      <span className="wl-bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Planned share of planned plus free time"><span className="wl-fill" style={{ width: pct + '%' }} /></span>
    </section>
  )
}
