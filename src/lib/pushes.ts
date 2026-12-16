// T4: postpone history helpers. Pure functions, reused by Insights.
import type { Push, Task } from './types.js'

const day = (iso: string) => iso.slice(0, 10)

/** Number of pushes made between two dates (YYYY-MM-DD, inclusive) across all tasks. */
export function pushesIn(tasks: Task[], from: string, to: string): number {
  let n = 0
  for (const t of tasks) for (const p of t.pushes ?? []) { const d = day(p.at); if (d >= from && d <= to) n++ }
  return n
}

/** The n most pushed tasks (at least one push), most pushed first. */
export function mostPushed(tasks: Task[], n: number): { task: Task; count: number }[] {
  return tasks
    .map((task) => ({ task, count: task.pushes?.length ?? 0 }))
    .filter((x) => x.count > 0)
    .sort((a, b) => b.count - a.count || a.task.title.localeCompare(b.task.title))
    .slice(0, n)
}

/**
 * True when a push should trigger the "this keeps slipping" offer: 3 or more pushes, the newest
 * one is today, and (from the 4th on) the previous push was not also today, so once per day.
 */
export function shouldOffer(t: Task, now: Date | string = new Date()): boolean {
  const ps = t.pushes ?? []
  if (ps.length < 3 || t.status !== 'active') return false
  const today = typeof now === 'string' ? day(now) : now.toISOString().slice(0, 10)
  if (day(ps[ps.length - 1].at) !== today) return false
  return ps.length === 3 || day(ps[ps.length - 2].at) !== today
}

/** Text for one push, e.g. "Moved from 12 Dec to 15 Dec, snooze". */
export function describePush(p: Push, nice: (s: string) => string): string {
  const how = p.how === 'tomorrow' ? 'moved to tomorrow' : p.how ?? 'edit'
  return `Moved${p.from ? ` from ${nice(p.from)}` : ''} to ${nice(p.to)}, ${how}`
}

/** Drag on the calendar: carry over the push when the date got later. */
export function withDragPush(before: Task, after: Task, at = new Date().toISOString()): Task {
  if (!before.dueDate || !after.dueDate || after.dueDate <= before.dueDate) return after
  return { ...after, pushes: [...(before.pushes ?? []), { from: before.dueDate, to: after.dueDate, at, how: 'drag' }] }
}
