import { useState } from 'react'
import './TaskWaiting.css'
import { DateInput } from '../inputs'
import { today } from '../lib/dates'
import { defaultFollowUp, startWaiting } from '../lib/waiting'
import type { Task } from '../lib/types'
import { Field, Modal, useApp } from '../ui'

/** Waiting for someone: checkbox plus who and follow-up date, used in the task form. */
export default function TaskWaiting({ t, set }: { t: Task; set: (p: Partial<Task>) => void }) {
  const w = t.waiting
  return (
    <div className="wt-box">
      <label className="check"><input type="checkbox" checked={!!w}
        onChange={(e) => set({ waiting: e.target.checked ? startWaiting('', defaultFollowUp()) : undefined })} /> Waiting on someone</label>
      {w && (
        <div className="wt-fields">
          <Field label="Waiting for"><input value={w.who} placeholder="Who or what" onChange={(e) => set({ waiting: { ...w, who: e.target.value } })} /></Field>
          <Field label="Follow up on"><DateInput optional label="Follow up on" value={w.followUp} onChange={(v) => set({ waiting: { ...w, followUp: v } })} /></Field>
        </div>
      )}
    </div>
  )
}

/** Quick action for task cards: "Waiting" opens an inline row, "Got it" clears waiting. */
export function WaitingAction({ task }: { task: Task }) {
  const { update, toast } = useApp()
  const [open, setOpen] = useState(false)
  const [who, setWho] = useState('')
  const [on, setOn] = useState<string | undefined>(defaultFollowUp())
  // repeating tasks and bills are not "waiting on someone"; keep their rows short
  if (task.status !== 'active' || ((task.recurrence || task.amount) && !task.waiting)) return null
  const mutate = (fn: (x: Task) => void) => update((d) => { const x = d.tasks.find((y) => y.id === task.id); if (x) fn(x) })
  if (task.waiting) return (
    <button className="btn ghost sm" onClick={() => {
      const prev = task.waiting
      mutate((x) => { x.waiting = undefined })
      toast('Got it, back on your lists', () => mutate((x) => { x.waiting = prev }))
    }}>Got it</button>
  )
  if (!open) return <button className="btn ghost sm" onClick={() => { setWho(''); setOn(defaultFollowUp()); setOpen(true) }}>Waiting</button>
  return (
    <span className="wt-inline">
      <input value={who} autoFocus placeholder="Waiting for who?" aria-label="Waiting for" onChange={(e) => setWho(e.target.value)} />
      <DateInput optional label="Follow up on" min={today()} value={on} onChange={setOn} />
      <button className="btn primary sm" disabled={!who.trim()} onClick={() => {
        mutate((x) => { x.waiting = startWaiting(who, on) })
        toast('Waiting for ' + who.trim(), () => mutate((x) => { x.waiting = undefined }))
        setOpen(false)
      }}>Save</button>
      <button className="btn ghost sm" onClick={() => setOpen(false)}>Cancel</button>
    </span>
  )
}

/** Can this task be put on "waiting" (or taken off it) from a menu? Same rule as WaitingAction. */
export const canWait = (task: Task) => task.status === 'active' && !((task.recurrence || task.amount) && !task.waiting)

/** "Waiting for…" as a dialog, opened from a row's menu. */
export function WaitingDialog({ task, onClose }: { task: Task; onClose: () => void }) {
  const { update, toast } = useApp()
  const [who, setWho] = useState('')
  const [on, setOn] = useState<string | undefined>(defaultFollowUp())
  const mutate = (fn: (x: Task) => void) => update((d) => { const x = d.tasks.find((y) => y.id === task.id); if (x) fn(x) })
  const save = () => {
    if (!who.trim()) return
    mutate((x) => { x.waiting = startWaiting(who, on) })
    toast('Waiting for ' + who.trim(), () => mutate((x) => { x.waiting = undefined }))
    onClose()
  }
  return (
    <Modal title="Waiting for…" onClose={onClose}
      footer={<><span className="spacer" /><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!who.trim()} onClick={save}>Save</button></>}>
      <p className="muted small">{task.title}</p>
      <Field label="Waiting for"><input value={who} placeholder="Who or what" onChange={(e) => setWho(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') save() }} /></Field>
      <Field label="Follow up on"><DateInput optional label="Follow up on" min={today()} value={on} onChange={setOn} /></Field>
    </Modal>
  )
}

/** "Got it": clears waiting, with undo. */
export function useGotIt() {
  const { update, toast } = useApp()
  return (task: Task) => {
    const prev = task.waiting
    const mutate = (fn: (x: Task) => void) => update((d) => { const x = d.tasks.find((y) => y.id === task.id); if (x) fn(x) })
    mutate((x) => { x.waiting = undefined })
    toast('Got it, back on your lists', () => mutate((x) => { x.waiting = prev }))
  }
}
