import { useState } from 'react'
import '../blocking.css'
import { addBlocker, removeBlocker, wouldCycle } from '../lib/blocking'
import type { Task } from '../lib/types'
import { LineIcon, useApp } from '../ui'

/** T7: "Starts after" picker inside the task form. */
export default function TaskBlockers({ t, set }: { t: Task; set: (p: Partial<Task>) => void }) {
  const { state } = useApp()
  const [q, setQ] = useState('')
  const [note, setNote] = useState('')
  const chosen = t.blockedBy ?? []
  const byId = new Map(state.tasks.map((x) => [x.id, x]))
  const needle = q.trim().toLowerCase()
  const hits = needle
    ? state.tasks.filter((x) => x.status === 'active' && x.id !== t.id && !chosen.includes(x.id) && x.title.toLowerCase().includes(needle)).slice(0, 6)
    : []
  const withSelf = (all: Task[]) => (all.some((x) => x.id === t.id) ? all : [...all, t])
  const pick = (x: Task) => {
    if (wouldCycle(withSelf(state.tasks), t.id, x.id)) { setNote(`"${x.title}" already waits on this task, so it would loop.`); return }
    setNote(''); setQ('')
    set({ blockedBy: addBlocker(t, x.id).blockedBy })
  }
  return (
    <div className="field">
      <span className="field-label">Starts after</span>
      <div className="blk-box">
        {chosen.length > 0 && (
          <div className="blk-chips">
            {chosen.map((id) => (
              <span key={id} className="blk-chip">
                <span>{byId.get(id)?.title ?? 'Removed task'}</span>
                <button type="button" className="icon-btn" aria-label={`Remove ${byId.get(id)?.title ?? 'blocker'}`} onClick={() => set({ blockedBy: removeBlocker(t, id).blockedBy })}><LineIcon name="close" size={16} /></button>
              </span>
            ))}
          </div>
        )}
        <input value={q} placeholder="Search tasks to wait for" aria-label="Search tasks to wait for" onChange={(e) => { setQ(e.target.value); setNote('') }} />
        {hits.length > 0 && (
          <ul className="blk-results">
            {hits.map((x) => <li key={x.id}><button type="button" className="blk-pick" onClick={() => pick(x)}>{x.title}</button></li>)}
          </ul>
        )}
        {needle && hits.length === 0 && <span className="blk-note">No matching active tasks.</span>}
        {note && <span className="blk-note" role="status">{note}</span>}
      </div>
    </div>
  )
}
