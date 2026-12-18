// T10: stuck tasks in the weekly review.
import { useMemo, useState } from 'react'
import { addDays, today } from '../lib/dates'
import { stuckTasks } from '../lib/stuck'
import { moveTask } from '../lib/taskflow'
import { DateInput } from '../inputs'
import { MoreMenu } from '../popover'
import { stagger, useApp } from '../ui'
import './stuck.css'

export function StuckSection() {
  const { state, update, toast } = useApp()
  const ref = today()
  const items = useMemo(() => stuckTasks(state, ref), [state, ref])
  const [dating, setDating] = useState<string | null>(null)
  const change = (id: string, fn: (t: import('../lib/types').Task) => void, msg: string, undo?: boolean) => {
    const before = state.tasks.find((x) => x.id === id)
    if (!before) return
    update((d) => { const t = d.tasks.find((x) => x.id === id); if (t) fn(t) })
    toast(msg, undo ? () => update((d) => { const i = d.tasks.findIndex((x) => x.id === id); if (i >= 0) d.tasks[i] = before }) : undefined)
  }
  return (
    <div className="card enter stk" style={stagger(6)}>
      <h3 className="sub-title">Stuck <span className="count">{items.length}</span></h3>
      {items.length === 0 ? <p className="muted small">Nothing stuck. Nice.</p> : (
        <ul className="stk-list">{items.map(({ task, label }) => (
          <li key={task.id} className="stk-row">
            <span className="stk-text"><b>{task.title}</b><small className="muted">{label}</small></span>
            <span className="stk-actions">
              <button className="btn ghost sm" onClick={() => setDating(dating === task.id ? null : task.id)}>New date</button>
              <MoreMenu label={`More actions for ${task.title}`} items={[
                { label: 'Keep', icon: 'check', onClick: () => change(task.id, (t) => { t.stuckOkUntil = addDays(ref, 30) }, 'Hidden from Stuck for 30 days', true) },
                { label: 'Someday', icon: 'clock', onClick: () => change(task.id, (t) => { t.someday = true }, 'Moved to Someday', true) },
                { label: 'Drop', icon: 'close', onClick: () => change(task.id, (t) => { t.status = 'archived' }, 'Dropped', true) },
              ]} />
            </span>
            {dating === task.id && (
              <div className="stk-date">
                <DateInput min={ref} label={`New date for ${task.title}`} onChange={(v) => {
                  if (!v) return
                  setDating(null)
                  const n = moveTask(task, v, 'review')
                  update((d) => { const i = d.tasks.findIndex((x) => x.id === task.id); if (i >= 0) d.tasks[i] = n })
                  toast('Moved to ' + v, () => update((d) => { const i = d.tasks.findIndex((x) => x.id === task.id); if (i >= 0) d.tasks[i] = task }))
                }} />
              </div>
            )}
          </li>
        ))}</ul>
      )}
    </div>
  )
}
