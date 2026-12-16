// T7: task dependencies ("Starts after"). Pure functions, no UI.
import { openBlockers } from './taskflow.js'
import type { Task } from './types.js'

/** True when making `blockerId` a blocker of `taskId` would create a loop (including self). */
export function wouldCycle(tasks: Task[], taskId: string, blockerId: string): boolean {
  if (taskId === blockerId) return true
  const byId = new Map(tasks.map((t) => [t.id, t]))
  const seen = new Set<string>()
  const stack = [blockerId]
  while (stack.length) {
    const id = stack.pop()!
    if (id === taskId) return true
    if (seen.has(id)) continue
    seen.add(id)
    stack.push(...(byId.get(id)?.blockedBy ?? []))
  }
  return false
}

export function addBlocker(t: Task, blockerId: string): Task {
  if (t.id === blockerId || t.blockedBy?.includes(blockerId)) return t
  return { ...t, blockedBy: [...(t.blockedBy ?? []), blockerId] }
}

export function removeBlocker(t: Task, blockerId: string): Task {
  if (!t.blockedBy?.includes(blockerId)) return t
  const left = t.blockedBy.filter((x) => x !== blockerId)
  const out: Task = { ...t, blockedBy: left }
  if (!left.length) delete out.blockedBy
  return out
}

/** Tasks that had open blockers before and have none after. */
export function unlockedBy(before: Task[], after: Task[]): Task[] {
  const was = new Set(before.filter((t) => t.status === 'active' && openBlockers(t, before).length > 0).map((t) => t.id))
  return after.filter((t) => was.has(t.id) && t.status === 'active' && openBlockers(t, after).length === 0)
}

/** Tasks that wait on `id`. */
export function dependents(tasks: Task[], id: string): Task[] {
  return tasks.filter((t) => t.blockedBy?.includes(id))
}

/** Remove a deleted task's id from everyone's blockedBy (mutates a draft list). */
export function dropBlocker(tasks: Task[], id: string): void {
  for (let i = 0; i < tasks.length; i++) tasks[i] = removeBlocker(tasks[i], id)
}

export function unlockMessage(unlocked: Task[]): string {
  if (!unlocked.length) return ''
  return `Now you can start: ${unlocked[0].title}${unlocked.length > 1 ? ` (+${unlocked.length - 1} more)` : ''}`
}

/** Toast "Now you can start: X" when `after` unblocked something. Returns true if it toasted. */
export function notifyUnlocked(before: Task[], after: Task[], toast: (msg: string, undo?: () => void) => void, undo?: () => void): boolean {
  const msg = unlockMessage(unlockedBy(before, after))
  if (!msg) return false
  toast(msg, undo)
  return true
}

/** Call site helper: task `id` was just completed (state.tasks as it was before the update). */
export function notifyDone(before: Task[], id: string, toast: (msg: string, undo?: () => void) => void, undo?: () => void): boolean {
  const after = before.map((t) => (t.id === id && !t.recurrence ? { ...t, status: 'done' as const } : t))
  return notifyUnlocked(before, after, toast, undo)
}

/** "Starts after: A (+2 more)" or '' when nothing is open. */
export function blockerLine(t: Task, all: Task[]): string {
  const open = openBlockers(t, all)
  return open.length ? `Starts after: ${open[0].title}${open.length > 1 ? ` (+${open.length - 1} more)` : ''}` : ''
}
