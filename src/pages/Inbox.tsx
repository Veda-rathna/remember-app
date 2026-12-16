import { useState } from 'react'
import '../inbox.css'
import { Select, DateInput } from '../inputs'
import { visibleAreas } from '../lib/areas'
import { doneSorting, setArea, sortToDate, sortToSomeday } from '../lib/inbox'
import { today } from '../lib/dates'
import { dropBlocker } from '../lib/blocking'
import type { Task } from '../lib/types'
import { ask, useApp } from '../ui'

/** The row of small sorting buttons under one inbox item. */
export function InboxTools({ task }: { task: Task }) {
  const { state, update, toast } = useApp()
  const [picking, setPicking] = useState(false)
  const patch = (fn: (t: Task) => Task) => update((d) => { const i = d.tasks.findIndex((x) => x.id === task.id); if (i >= 0) d.tasks[i] = fn(d.tasks[i]) })
  const restore = () => update((d) => { const i = d.tasks.findIndex((x) => x.id === task.id); if (i >= 0) d.tasks[i] = task })
  const date = (v: string) => { patch((t) => sortToDate(t, v)); toast('Sorted', restore) }
  const areas = visibleAreas(state)
  return (
    <div className="inb-tools">
      <button className="btn ghost sm" onClick={() => date(today())}>Today</button>
      {picking ? (
        <span className="inb-pick"><DateInput value={undefined} optional onChange={(v) => { if (v) { setPicking(false); date(v) } }} /></span>
      ) : <button className="btn ghost sm" onClick={() => setPicking(true)}>Pick date</button>}
      <Select className="inb-area" aria-label="Area" value={task.areaId ?? ''} onChange={(e) => patch((t) => setArea(t, e.target.value || undefined))}>
        <option value="">Area</option>
        {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
      </Select>
      <button className="btn ghost sm" onClick={() => { patch(sortToSomeday); toast('Moved to Someday', restore) }}>Someday</button>
      {task.areaId && <button className="btn ghost sm" onClick={() => { patch(doneSorting); toast('Sorted', restore) }}>Done sorting</button>}
      <button className="btn ghost sm" onClick={async () => {
        if (await ask({ title: 'Delete this task?', ok: 'Delete', danger: true })) {
          update((d) => { d.tasks = d.tasks.filter((x) => x.id !== task.id); dropBlocker(d.tasks, task.id) })
          toast('Deleted', () => update((d) => { d.tasks.unshift(task) }))
        }
      }}>Delete</button>
    </div>
  )
}
