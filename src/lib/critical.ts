// T8: rule-based "critical" score for active tasks. Pure functions, no UI.
import { diffDays } from './dates.js'
import { isParked, pushCount } from './taskflow.js'
import type { Priority, State, Task } from './types.js'

export interface Scored { score: number; reasons: string[] }

const PRIO: Record<Priority, number> = { urgent: 40, high: 25, medium: 10, low: 0 }
export const CRITICAL_MIN = 30

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`

/** Points and a phrase for how close a date is. `weight` scales the points (deadline weighs more). */
function dateBand(date: string | undefined, ref: string, label: string, weight: number): { pts: number; why: string } | null {
  if (!date) return null
  const d = diffDays(ref, date.slice(0, 10))
  if (d < 0) return { pts: Math.round(30 * weight), why: `${label} passed ${plural(-d, 'day')} ago` }
  if (d === 0) return { pts: Math.round(25 * weight), why: `${label} today` }
  if (d <= 2) return { pts: Math.round(18 * weight), why: `${label} in ${plural(d, 'day')}` }
  if (d <= 7) return { pts: Math.round(8 * weight), why: `${label} in ${plural(d, 'day')}` }
  return null
}

export function scoreTask(t: Task, st: Pick<State, 'tasks'> & Partial<Pick<State, 'goals'>>, ref: string): Scored {
  if (t.status !== 'active' || isParked(t, st.tasks)) return { score: 0, reasons: [] }
  const parts: { pts: number; why: string }[] = []
  if (PRIO[t.priority] > 0) parts.push({ pts: PRIO[t.priority], why: t.priority[0].toUpperCase() + t.priority.slice(1) })
  const dl = dateBand(t.deadline, ref, 'Deadline', 1)
  const due = dateBand(t.dueDate, ref, 'Due', 0.7)
  if (dl) parts.push({ pts: dl.pts, why: dl.why })
  if (due) parts.push({ pts: due.pts, why: due.why })
  const pushes = pushCount(t)
  if (pushes) parts.push({ pts: Math.min(24, pushes * 6), why: `Pushed ${plural(pushes, 'time')}` })
  const waiting = st.tasks.filter((x) => x.status === 'active' && x.id !== t.id && x.blockedBy?.includes(t.id)).length
  if (waiting) parts.push({ pts: Math.min(30, waiting * 10), why: `${plural(waiting, 'task')} wait${waiting === 1 ? 's' : ''} on this` })
  const goal = t.goalId ? st.goals?.find((g) => g.id === t.goalId) : undefined
  if (goal?.targetDate && !goal.done) {
    const d = diffDays(ref, goal.targetDate.slice(0, 10))
    if (d <= 30) parts.push({ pts: 10, why: 'Goal date is near' })
  }
  parts.sort((a, b) => b.pts - a.pts)
  return { score: parts.reduce((s, p) => s + p.pts, 0), reasons: parts.map((p) => p.why) }
}

/** The top n active tasks worth a second look (score 30 or more), highest first. */
export function criticalTasks(st: Pick<State, 'tasks'> & Partial<Pick<State, 'goals'>>, ref: string, n = 3): { task: Task; score: number; reasons: string[] }[] {
  return st.tasks
    .map((task) => ({ task, ...scoreTask(task, st, ref) }))
    .filter((x) => x.score >= CRITICAL_MIN)
    .sort((a, b) => b.score - a.score || a.task.title.localeCompare(b.task.title))
    .slice(0, n)
}
