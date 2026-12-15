// Time blocks, clash checks and the schedule health meter.
import { addDays, addInterval, diffDays, nice, parse, today } from './dates.js'
import type { Habit, Plan, Recurrence, RepeatKind, State, Task } from './types.js'

export const DEFAULT_DURATION = 60
export const HABIT_DURATION = 30

/** Prefix for block ids that come from habits, so they never collide with task ids. */
export const HABIT_BLOCK = 'habit:'

/** Dates between from and to (inclusive) on which a habit is planned. */
export function habitDates(h: Pick<Habit, 'days' | 'createdAt' | 'archived'>, from: string, to: string): string[] {
  if (h.archived) return []
  const out: string[] = []
  let d = from < h.createdAt ? h.createdAt : from
  for (let g = 0; d <= to && g < 800; g++, d = addDays(d, 1)) if (!h.days?.length || h.days.includes(weekday(d))) out.push(d)
  return out
}

/** Time blocks of a timed habit; untimed habits take no time on the calendar. */
export function habitBlocks(h: Habit, from: string, to: string): Block[] {
  if (!h.time) return []
  const start = toMin(h.time)
  const end = Math.min(24 * 60, start + Math.max(5, h.durationMin ?? HABIT_DURATION))
  return habitDates(h, from, to).map((date) => ({ taskId: HABIT_BLOCK + h.id, title: h.name, date, start, end }))
}

export function weekday(date: string): number {
  const [y, m, d] = parse(date)
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay()
}

/** Next date of a recurrence after `date`. Handles weekday-only repeats (weekdays / weekends). */
export function stepRecurrence(date: string, r: Recurrence): string {
  let next = addInterval(date, r.every, r.unit, r.anchorDay)
  if (r.weekdays?.length) {
    let guard = 0
    while (!r.weekdays.includes(weekday(next)) && guard++ < 8) next = addDays(next, 1)
  }
  return next
}

export function repeatToRecurrence(k: RepeatKind | undefined): Recurrence | undefined {
  switch (k) {
    case 'daily': return { every: 1, unit: 'day', anchor: 'schedule' }
    case 'weekly': return { every: 1, unit: 'week', anchor: 'schedule' }
    case 'weekdays': return { every: 1, unit: 'day', anchor: 'schedule', weekdays: [1, 2, 3, 4, 5] }
    case 'weekends': return { every: 1, unit: 'day', anchor: 'schedule', weekdays: [0, 6] }
    default: return undefined
  }
}

export function recurrenceToRepeat(r: Recurrence | undefined): RepeatKind {
  if (!r) return 'none'
  if (r.weekdays?.length === 5) return 'weekdays'
  if (r.weekdays?.length === 2) return 'weekends'
  if (r.every === 1 && r.unit === 'day') return 'daily'
  if (r.every === 1 && r.unit === 'week') return 'weekly'
  return 'none'
}

/** The recurrence a plan task should have right now, from the plan's toggles. */
export function planRecurrence(plan: Plan, t: Task): Recurrence | undefined {
  if (plan.repeatsOn && t.planRepeat && t.planRepeat !== 'none') return repeatToRecurrence(t.planRepeat)
  if (plan.loop) return { every: Math.max(1, plan.cycleDays), unit: 'day', anchor: 'schedule' }
  return undefined
}

export const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + (m || 0)
}
export const fromMin = (n: number) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`
export function niceTime(hhmm?: string) {
  if (!hhmm) return ''
  const n = toMin(hhmm)
  const h = Math.floor(n / 60)
  const m = n % 60
  return `${((h + 11) % 12) + 1}${m ? ':' + String(m).padStart(2, '0') : ''} ${h < 12 ? 'AM' : 'PM'}`
}

export function pausedPlanIds(st: Pick<State, 'plans'>): Set<string> {
  return new Set((st.plans ?? []).filter((p) => p.paused).map((p) => p.id))
}

/** Dates on which a task happens between from and to (inclusive). */
export function occurrences(t: Pick<Task, 'dueDate' | 'recurrence'>, from: string, to: string, max = 400): string[] {
  if (!t.dueDate) return []
  if (!t.recurrence) return t.dueDate >= from && t.dueDate <= to ? [t.dueDate] : []
  const out: string[] = []
  let d = t.dueDate
  let guard = 0
  while (d <= to && guard++ < max) {
    if (d >= from) out.push(d)
    d = stepRecurrence(d, t.recurrence)
  }
  return out
}

export interface Block {
  taskId: string
  title: string
  date: string
  start: number
  end: number
}

export type BlockSource = Pick<Task, 'id' | 'title' | 'dueDate' | 'dueTime' | 'recurrence' | 'durationMin'>

export function taskBlocks(t: BlockSource, from: string, to: string, dflt = DEFAULT_DURATION): Block[] {
  if (!t.dueTime) return []
  const start = toMin(t.dueTime)
  const end = Math.min(24 * 60, start + Math.max(5, t.durationMin ?? dflt))
  return occurrences(t, from, to).map((date) => ({ taskId: t.id, title: t.title, date, start, end }))
}

export function stateBlocks(st: State, from: string, to: string, exclude?: Set<string>): Block[] {
  const paused = pausedPlanIds(st)
  const dflt = st.settings.defaultDurationMin ?? DEFAULT_DURATION
  const tasks = st.tasks
    .filter((t) => t.status === 'active' && !(t.planId && paused.has(t.planId)) && !exclude?.has(t.id))
    .flatMap((t) => taskBlocks(t, from, to, dflt))
  // timed habits are busy time too, so clash checks and auto-plan keep clear of them
  const habits = (st.habits ?? []).filter((h) => !exclude?.has(HABIT_BLOCK + h.id)).flatMap((h) => habitBlocks(h, from, to))
  return [...tasks, ...habits]
}

export const overlaps = (a: Block, b: Block) => a.date === b.date && a.start < b.end && b.start < a.end

export interface Clash { date: string; a: Block; b: Block }

export function findClashes(mine: Block[], others: Block[]): Clash[] {
  const byDate = new Map<string, Block[]>()
  for (const o of others) byDate.set(o.date, [...(byDate.get(o.date) ?? []), o])
  const out: Clash[] = []
  for (const a of mine) for (const b of byDate.get(a.date) ?? []) if (b.taskId !== a.taskId && overlaps(a, b)) out.push({ date: a.date, a, b })
  return out
}

/** How far ahead to look for clashes of a repeating task. */
export const HORIZON_DAYS = 28

export function clashesForTask(st: State, t: BlockSource, ref = today(), extra: Block[] = []): Clash[] {
  if (!t.dueTime || !t.dueDate) return []
  const from = t.dueDate < ref && t.recurrence ? ref : t.dueDate
  const to = addDays(from, t.recurrence ? HORIZON_DAYS : 0)
  const dflt = st.settings.defaultDurationMin ?? DEFAULT_DURATION
  const mine = taskBlocks(t, from, to, dflt)
  const others = [...stateBlocks(st, from, to, new Set([t.id])), ...extra]
  return findClashes(mine, others)
}

export function describeClash(c: Clash) {
  return `“${c.b.title}” ${niceTime(fromMin(c.b.start))}–${niceTime(fromMin(c.b.end))} on ${nice(c.date)}`
}

/**
 * The first time (15-minute steps, 6 AM–10 PM) on or after the task's slot where
 * none of its occurrences clash. Moves to later days if the day is full.
 */
export function nextFreeSlot(st: State, t: BlockSource, ref = today(), extra: Block[] = []): { date: string; time: string } | null {
  if (!t.dueDate || !t.dueTime) return null
  const dur = Math.max(5, t.durationMin ?? st.settings.defaultDurationMin ?? DEFAULT_DURATION)
  for (let day = 0; day < 14; day++) {
    const date = addDays(t.dueDate, day)
    const first = day === 0 ? Math.ceil(toMin(t.dueTime) / 15) * 15 : 6 * 60
    for (let m = first; m + dur <= 22 * 60; m += 15) {
      const cand = { ...t, dueDate: date, dueTime: fromMin(m) }
      if (!clashesForTask(st, cand, ref, extra).length) return { date, time: fromMin(m) }
    }
  }
  return null
}

/* ---------- Schedule health meter ---------- */

export interface HealthCause { date: string; text: string; points: number; kind: 'overlap' | 'packed' | 'nobreak' | 'deadlines' | 'overdue' }
export interface Health {
  score: number // 0 = calm, 100 = chaos
  level: 'good' | 'ok' | 'busy' | 'bad'
  label: string
  causes: HealthCause[]
  overlaps: number
}

export function healthLevel(score: number): Pick<Health, 'level' | 'label'> {
  if (score < 15) return { level: 'good', label: 'Well organised' }
  if (score < 40) return { level: 'ok', label: 'A little tight' }
  if (score < 70) return { level: 'busy', label: 'Crowded' }
  return { level: 'bad', label: 'Overloaded' }
}

/** Penalty points for one day of blocks plus that day's deadlines. */
export function dayPenalty(date: string, blocks: Block[], deadlines: string[]): HealthCause[] {
  const causes: HealthCause[] = []
  const bs = [...blocks].sort((a, b) => a.start - b.start)
  for (let i = 0; i < bs.length; i++)
    for (let j = i + 1; j < bs.length; j++)
      if (overlaps(bs[i], bs[j]))
        causes.push({ date, kind: 'overlap', points: 30, text: `${nice(date)}: “${bs[i].title}” overlaps “${bs[j].title}” (${niceTime(fromMin(bs[j].start))})` })
  // busy minutes (merge overlapping time so clashes aren't double-counted)
  let busy = 0
  let chainStart = -1
  let chainEnd = -1
  let longest = 0
  for (const b of bs) {
    if (chainStart < 0 || b.start > chainEnd + 10) {
      if (chainStart >= 0) { busy += chainEnd - chainStart; longest = Math.max(longest, chainEnd - chainStart) }
      chainStart = b.start
      chainEnd = b.end
    } else chainEnd = Math.max(chainEnd, b.end)
  }
  if (chainStart >= 0) { busy += chainEnd - chainStart; longest = Math.max(longest, chainEnd - chainStart) }
  if (busy > 10 * 60) causes.push({ date, kind: 'packed', points: 35, text: `${nice(date)}: ${Math.round(busy / 60)} hours planned, very packed` })
  else if (busy > 8 * 60) causes.push({ date, kind: 'packed', points: 20, text: `${nice(date)}: ${Math.round(busy / 60)} hours planned` })
  if (longest >= 180) causes.push({ date, kind: 'nobreak', points: 15, text: `${nice(date)}: ${Math.round(longest / 6) / 10} hours back to back with no break` })
  if (deadlines.length >= 3) causes.push({ date, kind: 'deadlines', points: 10 * (deadlines.length - 2), text: `${nice(date)}: ${deadlines.length} deadlines on the same day` })
  return causes
}

export function scheduleHealth(st: State, from: string, to: string, ref = today()): Health {
  const blocks = stateBlocks(st, from, to)
  const paused = pausedPlanIds(st)
  const deadlinesByDay = new Map<string, string[]>()
  for (const t of st.tasks) {
    if (t.status !== 'active' || !t.deadline || (t.planId && paused.has(t.planId))) continue
    const d = t.deadline.slice(0, 10)
    if (d >= from && d <= to) deadlinesByDay.set(d, [...(deadlinesByDay.get(d) ?? []), t.title])
  }
  const days = diffDays(from, to) + 1
  const causes: HealthCause[] = []
  const perDay: number[] = []
  for (let i = 0; i < days; i++) {
    const date = addDays(from, i)
    const c = dayPenalty(date, blocks.filter((b) => b.date === date), deadlinesByDay.get(date) ?? [])
    causes.push(...c)
    perDay.push(c.reduce((s, x) => s + x.points, 0))
  }
  const overdue = st.tasks.filter((t) => t.status === 'active' && !(t.planId && paused.has(t.planId)) && effectiveDue(t) && effectiveDue(t)! < ref).length
  let overduePts = 0
  if (overdue) {
    overduePts = Math.min(20, overdue * 5)
    causes.push({ date: ref, kind: 'overdue', points: overduePts, text: `${overdue} overdue task${overdue > 1 ? 's' : ''} still open` })
  }
  const max = Math.max(0, ...perDay)
  const avg = perDay.reduce((s, x) => s + x, 0) / Math.max(1, days)
  const base = days === 1 ? max : 0.6 * max + 0.4 * avg * Math.min(days, 7) / 2
  const score = Math.min(100, Math.round(base + overduePts))
  return { score, ...healthLevel(score), causes: causes.sort((a, b) => b.points - a.points), overlaps: causes.filter((c) => c.kind === 'overlap').length }
}

/** The date a task is really due: its deadline when it has one, else its due date. */
export function effectiveDue(t: Pick<Task, 'dueDate' | 'deadline'>): string | undefined {
  return t.deadline ? t.deadline.slice(0, 10) : t.dueDate
}

/** '2026-12-14T23:00' → '14 Dec, 11 PM' */
export function niceStamp(s?: string) {
  if (!s) return ''
  return s.length > 10 ? `${nice(s.slice(0, 10))}, ${niceTime(s.slice(11, 16))}` : nice(s)
}
