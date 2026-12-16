// T4: when a task has been pushed 3+ times, offer a few ways out. Mount <PushOfferHost /> once near the root.
import { useEffect, useState } from 'react'
import { dropBlocker } from './lib/blocking'
import { shouldOffer } from './lib/pushes'
import type { State, Task } from './lib/types'
import { Modal, ask } from './ui'
import './PushOffer.css'

export interface PushCtx { update: (fn: (d: State) => void) => void; go: (tab: 'tasks', focus?: string) => void; toast?: (msg: string) => void }
interface Offer { task: Task; ctx: PushCtx }

let current: Offer | null = null
const subs = new Set<() => void>()
const emit = () => subs.forEach((f) => f())
const close = () => { current = null; emit() }

/** Call right after a push was saved, with the task as saved. Opens the offer when it has slipped 3+ times (once per day). */
export function offerAfterPush(task: Task, ctx: PushCtx, now: Date = new Date()) {
  if (shouldOffer(task, now)) { current = { task, ctx }; emit() }
}

export function PushOfferHost() {
  const [, force] = useState(0)
  useEffect(() => { const f = () => force((n) => n + 1); subs.add(f); return () => { subs.delete(f) } }, [])
  if (!current) return null
  const { task, ctx } = current
  const open = () => { close(); ctx.go('tasks', task.id) }
  const someday = () => { ctx.update((d) => { const t = d.tasks.find((x) => x.id === task.id); if (t) t.someday = true }); ctx.toast?.('Moved to Someday'); close() }
  const del = async () => {
    if (!(await ask({ title: 'Delete this task?', body: 'Its history is deleted too.', ok: 'Delete', danger: true }))) return
    ctx.update((d) => { d.tasks = d.tasks.filter((x) => x.id !== task.id); dropBlocker(d.tasks, task.id) }); ctx.toast?.('Task deleted'); close()
  }
  return (
    <Modal title="This keeps slipping" onClose={close}>
      <p className="psh-lead">{task.title} has been pushed {task.pushes?.length ?? 0} times. What would help?</p>
      <div className="psh-list">
        <button className="btn" onClick={open}>Break into steps</button>
        <button className="btn" onClick={open}>Mark waiting</button>
        <button className="btn" onClick={someday}>Move to Someday</button>
        <button className="btn danger ghost" onClick={del}>Delete</button>
        <button className="btn ghost" onClick={close}>Keep it</button>
      </div>
    </Modal>
  )
}
