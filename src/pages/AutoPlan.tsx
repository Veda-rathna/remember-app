// Auto-plan: finds free slots for tasks that have no time yet, most important first.
import { useMemo, useState } from 'react'
import { applyProposals, autoSchedule, defaultAutoOptions } from '../lib/autoschedule'
import { nice } from '../lib/dates'
import { niceTime } from '../lib/schedule'
import { Field, LineIcon, Modal, useApp } from '../ui'
import './AutoPlan.css'

export default function AutoPlan({ taskIds, days: startDays, onClose }: { taskIds?: string[]; days?: number; onClose: () => void }) {
  const { state, update, toast } = useApp()
  const base = useMemo(() => defaultAutoOptions(state), [state])
  const [days, setDays] = useState(startDays ?? (taskIds ? 7 : base.days))
  const [ws, setWs] = useState(base.workStart)
  const [we, setWe] = useState(base.workEnd)
  const r = useMemo(() => autoSchedule(state, { ...base, days, workStart: ws, workEnd: we }, taskIds), [state, base, days, ws, we, taskIds])
  const [off, setOff] = useState<Set<string>>(new Set())
  const chosen = r.placed.filter((p) => !off.has(p.taskId))
  const apply = () => {
    const before = state.tasks
    update((d) => {
      d.tasks = applyProposals(d.tasks, chosen)
      d.settings.workStart = ws
      d.settings.workEnd = we
    })
    toast(`${chosen.length} task${chosen.length === 1 ? '' : 's'} placed in your calendar`, () => update((d) => { d.tasks = before }))
    onClose()
  }
  let lastDay = ''
  return (
    <Modal title="Auto-plan" onClose={onClose} wide
      footer={<><span className="muted small">{chosen.length} of {r.placed.length} selected</span><span className="spacer" /><button className="btn ghost" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={!chosen.length} onClick={apply}>Place {chosen.length || ''} task{chosen.length === 1 ? '' : 's'}</button></>}>
      <p className="muted">Tasks without a time are placed into free time, urgent and earlier-due first, with a short gap between things. Nothing changes until you press Place.</p>
      <div className="autoplan-opts">
        <div className="seg">{[1, 3, 7, 14].map((n) => <button key={n} aria-pressed={days === n} className={days === n ? 'seg-btn on' : 'seg-btn'} onClick={() => setDays(n)}>{n === 1 ? 'Today' : `${n} days`}</button>)}</div>
        <Field label="From"><input type="time" value={ws} onChange={(e) => e.target.value && setWs(e.target.value)} /></Field>
        <Field label="Until"><input type="time" value={we} onChange={(e) => e.target.value && setWe(e.target.value)} /></Field>
      </div>
      {r.placed.length === 0 && r.unplaced.length === 0 ? (
        <div className="empty"><h3>Nothing to place</h3><p>Every active task in this window already has a time. Tasks without a time (and without a repeat or bill amount) show up here.</p></div>
      ) : (
        <ul className="autoplan-list">
          {r.placed.map((p) => {
            const head = p.date !== lastDay ? (lastDay = p.date) : null
            return (
              <li key={p.taskId}>
                {head && <h4 className="plan-day">{nice(p.date)}</h4>}
                <label className={`plan-row ${off.has(p.taskId) ? 'off' : ''}`}>
                  <input type="checkbox" checked={!off.has(p.taskId)} onChange={() => setOff((s) => { const n = new Set(s); if (n.has(p.taskId)) n.delete(p.taskId); else n.add(p.taskId); return n })} />
                  <span className="plan-time">{niceTime(p.time)}</span>
                  <span className="plan-main"><b>{p.title}</b><small>{p.reason}{p.late ? ' · after its due date' : ''}</small></span>
                </label>
              </li>
            )
          })}
          {r.unplaced.map((u) => (
            <li key={u.taskId} className="plan-row off"><LineIcon name="warn" size={18} /><span className="plan-main"><b>{u.title}</b><small>{u.why}</small></span></li>
          ))}
        </ul>
      )}
    </Modal>
  )
}
