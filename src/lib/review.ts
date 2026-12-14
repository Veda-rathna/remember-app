// Weekly review: done vs planned, time per category, habits, money, and what was missed.
import { addDays, today } from './dates.js'
import { spentIn } from './finance.js'
import { habitRate } from './habits.js'
import { occurrences, pausedPlanIds } from './schedule.js'
import type { State } from './types.js'

export interface CatTime { id: string; name: string; color: string; focusMin: number; taskMin: number }
export interface Review {
  from: string
  to: string
  planned: number
  done: number
  onTime: number
  skipped: number
  rate: number
  missed: { taskId: string; title: string; date: string }[]
  byCategory: CatTime[]
  focusMin: number
  sessions: number
  habits: { planned: number; done: number }
  spent: number
  prevSpent: number
  prevRate: number
}

/** Counts for one Monday–Sunday week. */
function counts(st: State, from: string, to: string, ref: string) {
  let planned = 0, done = 0, onTime = 0, skipped = 0
  const missed: Review['missed'] = []
  const paused = pausedPlanIds(st)
  for (const t of st.tasks) {
    for (const h of t.history) {
      if (h.dueDate >= from && h.dueDate <= to) { planned++; if (h.skipped) skipped++ }
      if (!h.skipped && h.doneDate >= from && h.doneDate <= to) { done++; if (h.doneDate <= h.dueDate) onTime++ }
    }
    if (t.status !== 'active' || (t.planId && paused.has(t.planId))) continue
    const occ = occurrences(t, from, to)
    planned += occ.length
    // still pending and its day has passed: missed (shown once per task)
    if (t.dueDate && t.dueDate < ref && t.dueDate <= to) missed.push({ taskId: t.id, title: t.title, date: t.dueDate })
  }
  return { planned, done, onTime, skipped, missed }
}

export function weekReview(st: State, from: string, ref = today()): Review {
  const to = addDays(from, 6)
  const c = counts(st, from, to, ref)
  const prev = counts(st, addDays(from, -7), addDays(from, -1), ref)
  const cats = new Map(st.categories.map((k) => [k.id, k]))
  const by = new Map<string, CatTime>()
  const slot = (id?: string) => {
    const k = id && cats.get(id) ? id : 'other'
    if (!by.has(k)) { const cat = cats.get(k); by.set(k, { id: k, name: cat?.name ?? 'Other', color: cat?.color ?? '#7f7f7f', focusMin: 0, taskMin: 0 }) }
    return by.get(k)!
  }
  let focusMin = 0, sessions = 0
  const taskCat = new Map(st.tasks.map((t) => [t.id, t.categoryId]))
  for (const s of st.focusSessions ?? []) {
    const d = today(new Date(s.start))
    if (d < from || d > to) continue
    focusMin += s.minutes
    sessions++
    slot(s.categoryId ?? (s.taskId ? taskCat.get(s.taskId) : undefined)).focusMin += s.minutes
  }
  const dflt = st.settings.defaultDurationMin ?? 60
  for (const t of st.tasks) {
    if (!t.dueTime) continue
    for (const h of t.history) if (!h.skipped && h.doneDate >= from && h.doneDate <= to) slot(t.categoryId).taskMin += t.durationMin ?? dflt
  }
  const sum = (xs: { amount: number }[]) => xs.reduce((n, e) => n + e.amount, 0)
  return {
    from, to, ...c,
    rate: c.planned ? Math.min(1, c.done / c.planned) : 0,
    prevRate: prev.planned ? Math.min(1, prev.done / prev.planned) : 0,
    byCategory: [...by.values()].filter((x) => x.focusMin + x.taskMin > 0).sort((a, b) => b.focusMin + b.taskMin - (a.focusMin + a.taskMin)),
    focusMin, sessions,
    habits: habitRate(st.habits ?? [], from, to, ref),
    spent: sum(spentIn(st, { from, to })),
    prevSpent: sum(spentIn(st, { from: addDays(from, -7), to: addDays(from, -1) })),
  }
}
