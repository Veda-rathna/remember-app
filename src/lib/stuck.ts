// T10: tasks that keep getting pushed, are long overdue, or have been forgotten.
import { addDays, diffDays, today } from './dates.js'
import { pushCount } from './taskflow.js'
import type { State, Task } from './types.js'

export interface StuckItem { task: Task; why: 'pushed' | 'overdue' | 'untouched'; label: string }

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`

export function stuckTasks(st: State, ref = today()): StuckItem[] {
  const out: { item: StuckItem; rank: number }[] = []
  const cutoff = addDays(ref, -30)
  for (const t of st.tasks) {
    if (t.status !== 'active' || t.someday || t.inbox || t.recurrence) continue
    if (t.stuckOkUntil && t.stuckOkUntil > ref) continue
    if (t.waiting) {
      const f = t.waiting.followUp
      const late = f ? diffDays(f, ref) : 0
      if (f && late > 14) out.push({ item: { task: t, why: 'overdue', label: `Waiting ${plural(Math.floor(late / 7), 'week')}` }, rank: 5000 + late })
      continue
    }
    const pc = pushCount(t)
    const late = t.dueDate ? diffDays(t.dueDate, ref) : 0
    if (pc >= 3) out.push({ item: { task: t, why: 'pushed', label: `Pushed ${pc} times` }, rank: 10000 + pc })
    else if (late > 14) out.push({ item: { task: t, why: 'overdue', label: `Overdue ${late} days` }, rank: 5000 + late })
    else {
      const age = diffDays(t.createdAt.slice(0, 10), ref)
      const recentPush = (t.pushes ?? []).some((p) => p.at.slice(0, 10) > cutoff)
      if (age >= 30 && !recentPush && !t.history.length && (!t.dueDate || t.dueDate < cutoff)) {
        out.push({ item: { task: t, why: 'untouched', label: `Not touched in ${age} days` }, rank: age })
      }
    }
  }
  return out.sort((a, b) => b.rank - a.rank).slice(0, 10).map((x) => x.item)
}
