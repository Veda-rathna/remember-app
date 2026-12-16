// L1: everything one life area holds, for the area page.
import { addDays } from './dates.js'
import type { Goal, Habit, State, Task } from './types.js'

export interface AreaSummary {
  openTasks: Task[]
  habits: Habit[]
  goals: Goal[]
  lastDone?: { title: string; date: string }
  doneLast30: number
  focusMinLast30: number
}

export function areaSummary(st: State, areaId: string, ref: string): AreaSummary {
  const from = addDays(ref, -30)
  const tasks = st.tasks.filter((t) => t.areaId === areaId)
  const habits = st.habits.filter((h) => h.areaId === areaId && !h.archived)
  const goals = st.goals.filter((g) => g.areaId === areaId && !g.done)
  const openTasks = tasks.filter((t) => t.status === 'active').sort((a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999'))

  let lastDone: { title: string; date: string } | undefined
  let doneLast30 = 0
  const see = (title: string, date: string) => {
    if (date > ref) return
    if (!lastDone || date > lastDone.date) lastDone = { title, date }
    if (date > from) doneLast30++
  }
  for (const t of tasks) for (const c of t.history) if (!c.skipped) see(t.title, c.doneDate)
  for (const h of st.habits.filter((x) => x.areaId === areaId)) for (const [d, n] of Object.entries(h.log)) if (n > 0) see(h.name, d)

  const focusMinLast30 = st.focusSessions
    .filter((f) => f.areaId === areaId && f.start.slice(0, 10) > from && f.start.slice(0, 10) <= ref)
    .reduce((s, f) => s + f.minutes, 0)
  return { openTasks, habits, goals, lastDone, doneLast30, focusMinLast30 }
}
