// T9: buffer between the date you aim to finish and the real deadline.
import { addDays, diffDays, today } from './dates.js'
import type { Task } from './types.js'

export const DEFAULT_BUFFER = 2

export const bufferOf = (days?: number) => Math.max(0, Math.min(30, days ?? DEFAULT_BUFFER))

/** Aim date for a deadline: deadline minus buffer days, never before today. */
export function aimDate(deadline: string, bufferDays?: number, ref = today()): string {
  const d = addDays(deadline.slice(0, 10), -bufferOf(bufferDays))
  return d < ref ? ref : d
}

/** 'ok' before the aim date or without a deadline; 'buffer' past the aim date but within the deadline; 'late' after it. */
export function bufferState(t: Pick<Task, 'dueDate' | 'deadline' | 'status'>, ref = today()): 'ok' | 'buffer' | 'late' {
  if (t.status !== 'active' || !t.deadline || !t.dueDate) return 'ok'
  const dl = t.deadline.slice(0, 10)
  if (diffDays(dl, ref) > 0) return 'late'
  if (t.dueDate < ref && dl >= ref && dl > t.dueDate) return 'buffer'
  return 'ok'
}
