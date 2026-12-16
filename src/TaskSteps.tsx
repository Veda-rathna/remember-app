import { useState } from 'react'
import { addStep, moveStep, stepProgress, toggleStep } from './lib/steps'
import type { Task } from './lib/types'
import { Field, LineIcon, useApp } from './ui'
import './steps.css'

/** Steps editor, used inside the task form. */
export function TaskSteps({ t, set }: { t: Task; set: (p: Partial<Task>) => void }) {
  const [text, setText] = useState('')
  const steps = t.steps ?? []
  const put = (n: Task) => set({ steps: n.steps?.length ? n.steps : undefined })
  const add = () => { if (text.trim()) { put(addStep(t, text)); setText('') } }
  // the form edits a draft: ticking here must not complete the task, so toggle on a copy
  const tick = (id: string) => put(toggleStep({ ...t, doneWithSteps: false }, id))
  return (
    <Field label="Steps">
      <div className="stp-box">
        {steps.length > 0 && (
          <ul className="stp-list">
            {steps.map((s, i) => (
              <li key={s.id} className={s.done ? 'stp-item stp-done' : 'stp-item'}>
                <input type="checkbox" checked={s.done} aria-label={`Done: ${s.title}`} onChange={() => tick(s.id)} />
                <input className="stp-name" value={s.title} aria-label="Step name" onChange={(e) => set({ steps: steps.map((x) => (x.id === s.id ? { ...x, title: e.target.value } : x)) })} />
                <button type="button" className="icon-btn" aria-label="Move up" disabled={i === 0} onClick={() => put(moveStep(t, s.id, -1))}><LineIcon name="up" size={18} /></button>
                <button type="button" className="icon-btn" aria-label="Move down" disabled={i === steps.length - 1} onClick={() => put(moveStep(t, s.id, 1))}><LineIcon name="down" size={18} /></button>
                <button type="button" className="icon-btn" aria-label="Delete step" onClick={() => set({ steps: steps.filter((x) => x.id !== s.id).length ? steps.filter((x) => x.id !== s.id) : undefined })}><LineIcon name="close" size={18} /></button>
              </li>
            ))}
          </ul>
        )}
        <div className="stp-add">
          <input value={text} placeholder="Add a step" aria-label="New step" onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add() } }} />
          <button type="button" className="icon-btn" aria-label="Add step" onClick={add}><LineIcon name="plus" size={18} /></button>
        </div>
        {steps.length > 0 && (
          <label className="stp-check">
            <input type="checkbox" checked={!!t.doneWithSteps} onChange={(e) => set({ doneWithSteps: e.target.checked || undefined })} />
            Mark the task done when all steps are ticked
          </label>
        )}
      </div>
    </Field>
  )
}

/** On a task card: "3/7" count with a thin bar; tap to expand and tick steps. */
export function CardSteps({ t }: { t: Task }) {
  const { update } = useApp()
  const [open, setOpen] = useState(false)
  const { done, total } = stepProgress(t)
  if (!total) return null
  return (
    <div className="stp-card">
      <button type="button" className="stp-count linklike" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span>{done}/{total} steps</span>
        <span className="stp-bar"><span style={{ width: `${(done / total) * 100}%` }} /></span>
        <LineIcon name="chevDown" size={16} />
      </button>
      {open && (
        <ul className="stp-list">
          {(t.steps ?? []).map((s) => (
            <li key={s.id} className={s.done ? 'stp-item stp-done' : 'stp-item'}>
              <label className="stp-check">
                <input type="checkbox" checked={s.done} onChange={() => update((d) => { const i = d.tasks.findIndex((x) => x.id === t.id); if (i >= 0) d.tasks[i] = toggleStep(d.tasks[i], s.id) })} />
                <span className="stp-name">{s.title}</span>
              </label>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
