// Goals: one place that brings together the money saved, the steps done and the habits kept.
import { goalInfo } from './bills.js'
import { addDays, diffDays, today } from './dates.js'
import { taskStatus } from './engine.js'
import { doneOn, plannedOn } from './habits.js'
import type { Goal, State, Task } from './types.js'

export interface GoalProgress {
  money?: { saved: number; target: number; pct: number; perMonth?: number }
  steps?: { done: number; total: number; pct: number; next: Task[] }
  habits?: { done: number; planned: number; pct: number }
  overall: number
  daysLeft?: number
}

/** Habit check-ins are measured over this many days, up to the reference day. */
export const HABIT_WINDOW = 30

/** A step counts as done: one-time when finished, repeating when it is not overdue after a real completion. */
export function stepDone(t: Task, ref = today()): boolean {
  if (!t.recurrence) return t.status === 'done'
  return t.history.some((c) => !c.skipped) && taskStatus(t, ref) !== 'overdue'
}

export function goalProgress(st: State, goal: Goal, ref = today()): GoalProgress {
  const parts: number[] = []
  const out: GoalProgress = { overall: 0 }
  const target = goal.targetDate
  if (target) out.daysLeft = diffDays(ref, target)

  const sg = goal.savingsGoalId ? (st.savingsGoals ?? []).find((g) => g.id === goal.savingsGoalId) : undefined
  if (sg) {
    const end = target ?? sg.targetDate
    const i = goalInfo({ ...sg, targetDate: end }, ref)
    out.money = { saved: i.saved, target: sg.target, pct: i.pct, ...(i.perMonth ? { perMonth: i.perMonth } : {}) }
    parts.push(i.pct)
  }

  const tasks = st.tasks.filter((t) => t.goalId === goal.id && t.status !== 'archived')
  if (tasks.length) {
    const open = tasks.filter((t) => !stepDone(t, ref))
    const next = open.slice().sort((a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999') || a.title.localeCompare(b.title)).slice(0, 3)
    const done = tasks.length - open.length
    out.steps = { done, total: tasks.length, pct: done / tasks.length, next }
    parts.push(out.steps.pct)
  }

  const habits = (st.habits ?? []).filter((h) => h.goalId === goal.id && !h.archived)
  if (habits.length) {
    let planned = 0
    let done = 0
    for (const h of habits) {
      for (let k = 0; k < HABIT_WINDOW; k++) {
        const d = addDays(ref, -k)
        if (d < h.createdAt || !plannedOn(h, d)) continue
        planned++
        if (doneOn(h, d)) done++
      }
    }
    out.habits = { done, planned, pct: planned ? done / planned : 0 }
    if (planned) parts.push(out.habits.pct)
  }

  out.overall = parts.length ? parts.reduce((a, b) => a + b, 0) / parts.length : 0
  return out
}
