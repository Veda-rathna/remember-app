// Shared task helpers for the tasks/areas/analytics features. Pure functions, no UI.
import { today } from './dates.js'
import type { Push, Task } from './types.js'

/** T4: move a task to a new date and remember the push when it goes later. Returns a new task. */
export function moveTask(t: Task, to: string, how: Push['how'] = 'edit', at = new Date().toISOString()): Task {
  const from = t.dueDate
  const out: Task = { ...t, dueDate: to }
  if (from && to > from) out.pushes = [...(t.pushes ?? []), { from, to, at, how }]
  else if (!from && t.snoozedUntil) { /* no date before: not a push */ }
  return out
}

/** T4: remember a snooze as a push (snooze keeps dueDate, sets snoozedUntil). */
export function snoozeTask(t: Task, until: string, at = new Date().toISOString()): Task {
  return { ...t, snoozedUntil: until, pushes: [...(t.pushes ?? []), { from: t.dueDate ?? today(), to: until, at, how: 'snooze' }] }
}

export const pushCount = (t: Task) => t.pushes?.length ?? 0

/** T7: open blockers (ids of active tasks this one waits on). */
export function openBlockers(t: Task, all: Task[]): Task[] {
  if (!t.blockedBy?.length) return []
  const byId = new Map(all.map((x) => [x.id, x]))
  return t.blockedBy.map((id) => byId.get(id)).filter((x): x is Task => !!x && x.status === 'active' && !x.recurrence)
}

/** True when a task should stay off Today / Overdue lists: inbox, someday, waiting or blocked. */
export function isParked(t: Task, all: Task[]): boolean {
  return !!(t.inbox || t.someday || t.waiting || openBlockers(t, all).length)
}
