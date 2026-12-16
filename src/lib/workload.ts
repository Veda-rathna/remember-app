// A2: workload meter. Compares planned minutes with free working minutes over the next few days.
import { addDays } from './dates.js'
import { padFactor } from './estimates.js'
import { DEFAULT_DURATION, occurrences, pausedPlanIds, stateBlocks, toMin, weekday } from './schedule.js'
import { isParked } from './taskflow.js'
import type { State } from './types.js'

export interface DayLoad { date: string; plannedMin: number; freeMin: number }
export interface Workload { plannedMin: number; freeMin: number; overBy: number; perDay: DayLoad[] }

export function workload(st: State, ref: string, days = 7, nowMin?: number): Workload {
  const s = st.settings
  const last = addDays(ref, days - 1)
  const ws = toMin(s.workStart ?? '09:00')
  const we = toMin(s.workEnd ?? '21:00')
  const dflt = s.defaultDurationMin ?? DEFAULT_DURATION
  const pad = padFactor(st)
  const paused = pausedPlanIds(st)
  const parked = new Set(st.tasks.filter((t) => isParked(t, st.tasks)).map((t) => t.id))
  const blocks = stateBlocks(st, ref, last).filter((b) => !parked.has(b.taskId))
  const perDay: DayLoad[] = Array.from({ length: days }, (_, i) => ({ date: addDays(ref, i), plannedMin: 0, freeMin: 0 }))
  const byDate = new Map(perDay.map((d) => [d.date, d]))

  for (const b of blocks) {
    const d = byDate.get(b.date)
    if (d) d.plannedMin += b.end - b.start
  }
  for (const t of st.tasks) {
    if (t.status !== 'active' || t.dueTime || t.amount || t.source === 'google' || (t.planId && paused.has(t.planId)) || parked.has(t.id)) continue
    const mins = Math.round((t.durationMin ?? dflt) * pad)
    if (t.recurrence && t.dueDate) {
      for (const date of occurrences(t, ref, last)) { const d = byDate.get(date); if (d) d.plannedMin += mins }
    } else if (t.dueDate && t.dueDate <= last) {
      byDate.get(t.dueDate < ref ? ref : t.dueDate)!.plannedMin += mins
    }
  }

  for (const d of perDay) {
    if (s.workDays && !s.workDays.includes(weekday(d.date))) continue
    const from = d.date === ref && nowMin != null ? Math.max(ws, nowMin) : ws
    if (from >= we) continue
    const busy = blocks.filter((b) => b.date === d.date).map((b) => [Math.max(from, b.start), Math.min(we, b.end)] as const)
      .filter(([a, z]) => z > a).sort((x, y) => x[0] - y[0])
    let used = 0, end = -1
    for (const [a, z] of busy) {
      const from2 = Math.max(a, end)
      if (z > from2) used += z - from2
      end = Math.max(end, z)
    }
    d.freeMin = we - from - used
  }
  const plannedMin = perDay.reduce((n, d) => n + d.plannedMin, 0)
  const freeMin = perDay.reduce((n, d) => n + d.freeMin, 0)
  return { plannedMin, freeMin, overBy: Math.max(0, plannedMin - freeMin), perDay }
}

/** "18 h" style hours, one decimal only when needed. */
export const hoursText = (min: number) => { const h = min < 600 ? Math.round(min / 6) / 10 : Math.round(min / 60); return `${h} h` }
