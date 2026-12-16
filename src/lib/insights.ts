// A1: Insights. Looks back over a week, month or year: what got done, where the time went, how steady habits were.
import { weekStart } from './calendar.js'
import { addDays, addMonths, fmt, parse, today } from './dates.js'
import { estimateStats, type EstimateStats } from './estimates.js'
import { habitRate } from './habits.js'
import { pushesIn } from './pushes.js'
import { occurrences, pausedPlanIds } from './schedule.js'
import type { State } from './types.js'

export type PeriodKind = 'week' | 'month' | 'year'
export interface Range { from: string; to: string; label: string }

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const short = (m: number) => MONTHS[m - 1].slice(0, 3)
const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function weekLabel(from: string, to: string): string {
  const [fy, fm, fd] = parse(from)
  const [ty, tm, td] = parse(to)
  if (fy !== ty) return `${fd} ${short(fm)} ${fy} to ${td} ${short(tm)} ${ty}`
  if (fm !== tm) return `${fd} ${short(fm)} to ${td} ${short(tm)}`
  return `${fd} to ${td} ${short(tm)}`
}

/** The week (Monday to Sunday), month or year that is `offset` periods away from the one holding `ref`. */
export function periodRange(kind: PeriodKind, ref: string, offset = 0): Range {
  if (kind === 'week') {
    const from = addDays(weekStart(ref), offset * 7)
    const to = addDays(from, 6)
    return { from, to, label: weekLabel(from, to) }
  }
  if (kind === 'month') {
    const from = addMonths(ref.slice(0, 8) + '01', offset)
    const to = addDays(addMonths(from, 1), -1)
    const [y, m] = parse(from)
    return { from, to, label: `${MONTHS[m - 1]} ${y}` }
  }
  const y = parse(ref)[0] + offset
  return { from: fmt(y, 1, 1), to: fmt(y, 12, 31), label: String(y) }
}

/** The period just before the one given. */
export function prevRange(kind: PeriodKind, ref: string, offset = 0): Range { return periodRange(kind, ref, offset - 1) }

export interface TimeRow { areaId: string | null; name: string; color: string; minutes: number }
export interface TrendPoint { label: string; done: number; habitRate: number }
export interface Insights {
  tasks: { done: number; onTime: number; postponed: number; missed: number; skipped: number }
  focusMin: number
  timeByArea: TimeRow[]
  timeByGoal: { goalId: string; name: string; minutes: number }[]
  timeByPlan: { planId: string; name: string; minutes: number }[]
  habits: { planned: number; done: number; rate: number }
  routines: { planned: number; done: number; rate: number }
  goals: { reached: number; stepsDone: number }
  estimates: EstimateStats
  mostPostponed: { taskId: string; title: string; count: number }[]
  trend: TrendPoint[]
}

const rate = (done: number, planned: number) => (planned ? Math.min(1, done / planned) : 0)
const inRange = (d: string, from: string, to: string) => d >= from && d <= to
const sortMin = <T extends { minutes: number }>(xs: T[]) => xs.filter((x) => x.minutes > 0).sort((a, b) => b.minutes - a.minutes)

function doneIn(st: State, from: string, to: string): number {
  let n = 0
  for (const t of st.tasks) for (const c of t.history) if (!c.skipped && inRange(c.doneDate, from, to)) n++
  return n
}

/** Sub-periods for the trend line: 7 days, the weeks of a month, or 12 months. */
function subPeriods(from: string, to: string, days: number): { label: string; from: string; to: string }[] {
  if (days <= 8) return Array.from({ length: 7 }, (_, i) => { const d = addDays(from, i); return { label: DAY_SHORT[new Date(`${d}T00:00:00Z`).getUTCDay()], from: d, to: d } })
  if (days <= 32) {
    const out: { label: string; from: string; to: string }[] = []
    for (let s = from; s <= to; s = addDays(weekStart(s), 7)) {
      const end = addDays(weekStart(s), 6)
      out.push({ label: String(parse(s)[2]) + ' ' + short(parse(s)[1]), from: s, to: end < to ? end : to })
    }
    return out
  }
  return Array.from({ length: 12 }, (_, i) => {
    const f = addMonths(from, i)
    return { label: short(parse(f)[1]), from: f, to: addDays(addMonths(f, 1), -1) }
  })
}

export function insights(st: State, from: string, to: string, ref = today()): Insights {
  const paused = pausedPlanIds(st)
  const dflt = st.settings.defaultDurationMin ?? 60
  const taskById = new Map(st.tasks.map((t) => [t.id, t]))

  // tasks
  let done = 0, onTime = 0, missed = 0, skipped = 0
  let routPlanned = 0, routDone = 0, stepsDone = 0
  const areaMin = new Map<string, number>()
  const goalMin = new Map<string, number>()
  const planMin = new Map<string, number>()
  const add = (m: Map<string, number>, k: string, n: number) => m.set(k, (m.get(k) ?? 0) + n)
  const NONE = ''
  let focusMin = 0
  const credit = (min: number, areaId?: string, goalId?: string, planId?: string) => {
    add(areaMin, areaId ?? NONE, min)
    if (goalId) add(goalMin, goalId, min)
    if (planId) add(planMin, planId, min)
  }

  for (const t of st.tasks) {
    for (const c of t.history) {
      if (inRange(c.dueDate, from, to)) {
        if (c.skipped) skipped++
        else if (t.recurrence) routDone++
        if (t.recurrence) routPlanned++
        missed += c.missed ?? 0
      }
      if (!c.skipped && inRange(c.doneDate, from, to)) {
        done++
        if (c.doneDate <= c.dueDate) onTime++
        if (t.goalId) stepsDone++
        if (t.dueTime) credit(t.durationMin ?? dflt, t.areaId, t.goalId, t.planId)
      }
    }
    if (t.status !== 'active' || (t.planId && paused.has(t.planId))) continue
    if (t.recurrence) routPlanned += occurrences(t, from, to < ref ? to : ref).length
    else if (t.dueDate && !t.someday && inRange(t.dueDate, from, to) && t.dueDate < ref) missed++
  }

  for (const s of st.focusSessions ?? []) {
    if (!inRange(today(new Date(s.start)), from, to)) continue
    focusMin += s.minutes
    const t = s.taskId ? taskById.get(s.taskId) : undefined
    credit(s.minutes, s.areaId ?? t?.areaId, t?.goalId, t?.planId)
  }

  const areaName = new Map(st.lifeAreas.map((a) => [a.id, a]))
  const timeByArea: TimeRow[] = sortMin([...areaMin].map(([k, minutes]) => {
    const a = k ? areaName.get(k) : undefined
    return { areaId: a ? a.id : null, name: a?.name ?? 'No area', color: a?.color ?? '#7f7f7f', minutes }
  }))
  // unknown area ids fold into "No area"
  const merged: TimeRow[] = []
  for (const r of timeByArea) {
    const m = r.areaId === null ? merged.find((x) => x.areaId === null) : undefined
    if (m) m.minutes += r.minutes; else merged.push({ ...r })
  }
  merged.sort((a, b) => b.minutes - a.minutes)

  const goalName = new Map((st.goals ?? []).map((g) => [g.id, g.name]))
  const planName = new Map((st.plans ?? []).map((p) => [p.id, p.name]))
  const timeByGoal = sortMin([...goalMin].filter(([k]) => goalName.has(k)).map(([goalId, minutes]) => ({ goalId, name: goalName.get(goalId)!, minutes })))
  const timeByPlan = sortMin([...planMin].filter(([k]) => planName.has(k)).map(([planId, minutes]) => ({ planId, name: planName.get(planId)!, minutes })))

  const hr = habitRate(st.habits ?? [], from, to, ref)
  const counts = new Map<string, number>()
  for (const t of st.tasks) for (const p of t.pushes ?? []) if (inRange(p.at.slice(0, 10), from, to)) add(counts, t.id, 1)
  const mostPostponed = [...counts].map(([taskId, count]) => ({ taskId, title: taskById.get(taskId)?.title ?? '', count }))
    .sort((a, b) => b.count - a.count || a.title.localeCompare(b.title)).slice(0, 5)

  const days = Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1
  const trend = subPeriods(from, to, days).map((p) => {
    const h = habitRate(st.habits ?? [], p.from, p.to, ref)
    return { label: p.label, done: doneIn(st, p.from, p.to), habitRate: rate(h.done, h.planned) }
  })

  return {
    tasks: { done, onTime, postponed: pushesIn(st.tasks, from, to), missed, skipped },
    focusMin,
    timeByArea: merged, timeByGoal, timeByPlan,
    habits: { ...hr, rate: rate(hr.done, hr.planned) },
    routines: { planned: routPlanned, done: routDone, rate: rate(routDone, routPlanned) },
    goals: { reached: (st.goals ?? []).filter((g) => g.done && g.doneAt && inRange(g.doneAt, from, to)).length, stepsDone },
    estimates: estimateStats(st, from, to),
    mostPostponed, trend,
  }
}

export interface Deltas { done: number; onTimePct: number; postponed: number; habitPct: number; goalsReached: number; focusMin: number }
const pct = (n: number, of: number) => (of ? Math.round((n / of) * 100) : 0)

/** Change from the previous period for the headline numbers (percent values are in points). */
export function compare(cur: Insights, prev: Insights): Deltas {
  return {
    done: cur.tasks.done - prev.tasks.done,
    onTimePct: pct(cur.tasks.onTime, cur.tasks.done) - pct(prev.tasks.onTime, prev.tasks.done),
    postponed: cur.tasks.postponed - prev.tasks.postponed,
    habitPct: Math.round(cur.habits.rate * 100) - Math.round(prev.habits.rate * 100),
    goalsReached: cur.goals.reached - prev.goals.reached,
    focusMin: cur.focusMin - prev.focusMin,
  }
}
