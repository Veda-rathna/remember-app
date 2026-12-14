// Habits: what counts as done, streaks and the heatmap grid.
import { addDays, today } from './dates.js'
import { weekday } from './schedule.js'
import type { Habit } from './types.js'

export const plannedOn = (h: Pick<Habit, 'days'>, d: string) => !h.days?.length || h.days.includes(weekday(d))
export const countOn = (h: Habit, d: string) => h.log[d] ?? 0
export const doneOn = (h: Habit, d: string) => countOn(h, d) >= Math.max(1, h.target)

/** Add (or remove, with a negative step) one check-in for a day. Single-count habits toggle. */
export function checkIn(h: Habit, d: string, step = 1): Habit {
  const target = Math.max(1, h.target)
  const cur = countOn(h, d)
  const next = target === 1 ? (cur >= 1 ? 0 : 1) : Math.max(0, Math.min(target, cur + step))
  const log = { ...h.log }
  if (next) log[d] = next
  else delete log[d]
  return { ...h, log }
}

/**
 * Current streak: planned days in a row that were done, ending today (or yesterday while
 * today is still open). Days the habit is not planned on neither add nor break the streak.
 */
export function streak(h: Habit, ref = today()): { current: number; best: number } {
  const first = [h.createdAt, ...Object.keys(h.log)].sort()[0] ?? ref
  let current = 0
  let d = plannedOn(h, ref) && !doneOn(h, ref) ? addDays(ref, -1) : ref
  for (let g = 0; g < 3700 && d >= first; g++, d = addDays(d, -1)) {
    if (!plannedOn(h, d)) continue
    if (doneOn(h, d)) current++
    else break
  }
  let best = 0
  let run = 0
  for (let x = first, g = 0; x <= ref && g < 3700; x = addDays(x, 1), g++) {
    if (!plannedOn(h, x)) continue
    if (doneOn(h, x)) { run++; best = Math.max(best, run) } else if (x < ref) run = 0
  }
  return { current, best: Math.max(best, current) }
}

export interface HeatCell { date: string; ratio: number; level: 0 | 1 | 2 | 3 | 4; planned: boolean; future: boolean }

/** Monday-first week columns ending with the week of `ref`. One habit, or all habits combined. */
export function heatmap(habits: Habit[], ref = today(), weeks = 18): HeatCell[][] {
  const end = addDays(ref, (7 - ((weekday(ref) + 6) % 7)) - 1) // Sunday of this week
  const start = addDays(end, -(weeks * 7) + 1)
  const cols: HeatCell[][] = []
  for (let w = 0; w < weeks; w++) {
    const col: HeatCell[] = []
    for (let i = 0; i < 7; i++) {
      const date = addDays(start, w * 7 + i)
      const live = habits.filter((h) => !h.archived && h.createdAt <= date && plannedOn(h, date))
      const ratio = live.length ? live.reduce((t, h) => t + Math.min(1, countOn(h, date) / Math.max(1, h.target)), 0) / live.length : 0
      const level = (ratio <= 0 ? 0 : ratio < 0.34 ? 1 : ratio < 0.67 ? 2 : ratio < 1 ? 3 : 4) as HeatCell['level']
      col.push({ date, ratio, level, planned: live.length > 0, future: date > ref })
    }
    cols.push(col)
  }
  return cols
}

/** Planned vs done check-ins between two dates (inclusive), for reviews. */
export function habitRate(habits: Habit[], from: string, to: string, ref = today()) {
  let planned = 0
  let done = 0
  for (const h of habits) {
    if (h.archived) continue
    for (let d = from; d <= to && d <= ref; d = addDays(d, 1)) {
      if (d < h.createdAt || !plannedOn(h, d)) continue
      planned++
      if (doneOn(h, d)) done++
    }
  }
  return { planned, done }
}
