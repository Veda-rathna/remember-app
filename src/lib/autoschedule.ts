// Auto-schedule: places tasks that have no time into free slots, most important first.
import { addDays, today } from './dates.js'
import { DEFAULT_DURATION, effectiveDue, fromMin, pausedPlanIds, stateBlocks, toMin, weekday, type Block } from './schedule.js'
import { scoreTask } from './critical.js'
import { isParked } from './taskflow.js'
import { padFactor } from './estimates.js'
import type { Priority, State, Task } from './types.js'

export interface AutoOptions {
  from: string
  days: number
  workStart: string
  workEnd: string
  /** working weekdays (0 = Sunday); missing = every day */
  workDays?: number[]
  gapMin: number
  /** minutes since midnight now; slots today start after this */
  nowMin?: number
}
export interface Proposal { taskId: string; title: string; date: string; time: string; durationMin: number; late: boolean; reason: string }
export interface AutoResult { placed: Proposal[]; unplaced: { taskId: string; title: string; why: string }[] }

const RANK: Record<Priority, number> = { urgent: 0, high: 1, medium: 2, low: 3 }

export function defaultAutoOptions(st: State, now = new Date()): AutoOptions {
  const s = st.settings
  return {
    from: today(now), days: 7, workStart: s.workStart ?? '09:00', workEnd: s.workEnd ?? '21:00',
    workDays: s.workDays, gapMin: s.gapMin ?? 10, nowMin: now.getHours() * 60 + now.getMinutes(),
  }
}

/** Tasks that auto-schedule would pick by default: active, no time yet, due within the window or overdue or undated. */
export function autoCandidates(st: State, o: AutoOptions): Task[] {
  const paused = pausedPlanIds(st)
  const last = addDays(o.from, o.days - 1)
  return st.tasks.filter((t) => t.status === 'active' && !t.dueTime && !t.recurrence && !t.amount && t.source !== 'google' &&
    !(t.planId && paused.has(t.planId)) && !isParked(t, st.tasks) && (!t.dueDate || t.dueDate <= last))
}

export function autoSchedule(st: State, o: AutoOptions, taskIds?: string[]): AutoResult {
  const pool = taskIds ? st.tasks.filter((t) => taskIds.includes(t.id) && t.status === 'active') : autoCandidates(st, o)
  const dflt = st.settings.defaultDurationMin ?? DEFAULT_DURATION
  const pad = padFactor(st)
  const last = addDays(o.from, o.days - 1)
  const score = new Map(pool.map((t) => [t.id, scoreTask(t, st, o.from).score]))
  const order = [...pool].sort((a, b) =>
    score.get(b.id)! - score.get(a.id)! || RANK[a.priority] - RANK[b.priority] ||
    (effectiveDue(a) ?? '9999').localeCompare(effectiveDue(b) ?? '9999') ||
    (b.durationMin ?? dflt) - (a.durationMin ?? dflt) || a.title.localeCompare(b.title))
  const ids = new Set(pool.map((t) => t.id))
  const busy: Block[] = stateBlocks(st, o.from, last, ids)
  const ws = toMin(o.workStart)
  const we = toMin(o.workEnd)
  const out: AutoResult = { placed: [], unplaced: [] }
  for (const t of order) {
    const dur = Math.max(5, Math.ceil(((t.durationMin ?? dflt) * pad) / 5) * 5)
    if (dur > we - ws) { out.unplaced.push({ taskId: t.id, title: t.title, why: 'Longer than your working hours' }); continue }
    const due = effectiveDue(t)?.slice(0, 10)
    let slot: { date: string; start: number } | null = null
    for (let i = 0; i < o.days && !slot; i++) {
      const date = addDays(o.from, i)
      if (o.workDays?.length && !o.workDays.includes(weekday(date))) continue
      let m = ws
      if (i === 0 && o.nowMin !== undefined) m = Math.max(ws, Math.ceil((o.nowMin + 15) / 15) * 15)
      const day = busy.filter((b) => b.date === date)
      for (; m + dur <= we; m += 15) {
        const s = m, e = m + dur
        if (!day.some((b) => s < b.end + o.gapMin && b.start < e + o.gapMin)) { slot = { date, start: s }; break }
      }
    }
    if (!slot) { out.unplaced.push({ taskId: t.id, title: t.title, why: 'No free slot in the next ' + o.days + ' days' }); continue }
    busy.push({ taskId: t.id, title: t.title, date: slot.date, start: slot.start, end: slot.start + dur })
    const late = !!due && slot.date > due
    const reason = [t.priority[0].toUpperCase() + t.priority.slice(1), due ? (due < o.from ? 'overdue' : `due ${due}`) : 'no due date', `${dur} min`].join(' · ')
    out.placed.push({ taskId: t.id, title: t.title, date: slot.date, time: fromMin(slot.start), durationMin: dur, late, reason })
  }
  out.placed.sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time))
  return out
}

/** Writes accepted proposals into the tasks. A later due date is kept as the deadline. */
export function applyProposals(tasks: Task[], ps: Proposal[]): Task[] {
  const by = new Map(ps.map((p) => [p.taskId, p]))
  return tasks.map((t) => {
    const p = by.get(t.id)
    if (!p) return t
    const deadline = t.deadline ?? (t.dueDate && t.dueDate > p.date ? t.dueDate : undefined)
    return { ...t, dueDate: p.date, dueTime: p.time, durationMin: t.durationMin ?? p.durationMin, deadline }
  })
}
