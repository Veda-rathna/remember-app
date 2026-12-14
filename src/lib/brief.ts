// Daily brief: the morning summary and the evening "what's left" nudge.
// Pure, so the server can build the same text for push notifications.
import { addDays, diffDays, nice, today } from './dates.js'
import { buildEvents } from './calendar.js'
import { taskStatus, upcomingObligations } from './engine.js'
import { doneOn, plannedOn } from './habits.js'
import { fromMin, niceTime, occurrences, pausedPlanIds } from './schedule.js'
import type { State } from './types.js'

export interface BriefItem { id: string; title: string; time?: string; end?: number; done?: boolean; date?: string }
export interface BriefBill { id: string; label: string; date: string; amount: number; autopay: boolean }
export interface Brief {
  date: string
  timed: BriefItem[]
  dueToday: BriefItem[]
  overdue: BriefItem[]
  bills: BriefBill[]
  habitsLeft: { id: string; name: string }[]
  habitsPlanned: number
  doneToday: number
  focusMin: number
}

export function dailyBrief(st: State, ref = today()): Brief {
  const evs = buildEvents(st, ref, ref, ref, { showDone: true }).filter((e) => e.kind === 'task')
  const timed = evs.filter((e) => e.start !== undefined)
    .map((e) => ({ id: e.refId, title: e.title, time: fromMin(e.start!), end: e.end, done: !!e.done }))
  const dueToday = evs.filter((e) => e.start === undefined).map((e) => ({ id: e.refId, title: e.title, done: !!e.done }))
  const paused = pausedPlanIds(st)
  const overdue = st.tasks.filter((t) => !(t.planId && paused.has(t.planId)) && taskStatus(t, ref) === 'overdue')
    .map((t) => ({ id: t.id, title: t.title, date: t.dueDate })).sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''))
  const end = addDays(ref, 7)
  const subs = new Map(st.subscriptions.map((s) => [s.name, s]))
  const bills: BriefBill[] = upcomingObligations(st, 7, ref).map((o) => {
    const s = subs.get(o.label)
    return { id: s?.id ?? o.label, label: o.label, date: o.date, amount: o.amount, autopay: !!s?.autopay }
  })
  for (const t of st.tasks) {
    if (t.status !== 'active' || !t.amount) continue
    for (const d of occurrences(t, ref, end)) bills.push({ id: t.id, label: t.title, date: d, amount: t.amount, autopay: !!t.autopay })
    if (t.dueDate && t.dueDate < ref) bills.push({ id: t.id, label: t.title, date: t.dueDate, amount: t.amount, autopay: !!t.autopay })
  }
  bills.sort((a, b) => a.date.localeCompare(b.date))
  const live = (st.habits ?? []).filter((h) => !h.archived && plannedOn(h, ref))
  const doneToday = st.tasks.reduce((n, t) => n + t.history.filter((h) => !h.skipped && h.doneDate === ref).length, 0)
  const focusMin = (st.focusSessions ?? []).filter((s) => today(new Date(s.start)) === ref).reduce((n, s) => n + s.minutes, 0)
  return {
    date: ref, timed, dueToday, overdue, bills,
    habitsLeft: live.filter((h) => !doneOn(h, ref)).map((h) => ({ id: h.id, name: h.name })),
    habitsPlanned: live.length, doneToday, focusMin,
  }
}

const list = (xs: string[], max = 3) => xs.slice(0, max).join(', ') + (xs.length > max ? ` and ${xs.length - max} more` : '')
const money = (n: number, cur = 'INR') => { try { return new Intl.NumberFormat('en-IN', { style: 'currency', currency: cur, maximumFractionDigits: 0 }).format(n) } catch { return String(n) } }

/** Notification text. Evening returns null when nothing is left. */
export function briefText(b: Brief, kind: 'morning' | 'evening', nowMin = 18 * 60, currency = 'INR'): { title: string; body: string } | null {
  const lines: string[] = []
  if (kind === 'morning') {
    const todo = b.timed.filter((t) => !t.done)
    if (todo.length) lines.push(`${todo.length} scheduled: ${list(todo.map((t) => `${niceTime(t.time)} ${t.title}`))}`)
    const due = b.dueToday.filter((t) => !t.done)
    if (due.length) lines.push(`${due.length} due today: ${list(due.map((t) => t.title))}`)
    if (b.overdue.length) lines.push(`${b.overdue.length} overdue: ${list(b.overdue.map((t) => t.title), 2)}`)
    const manual = b.bills.filter((x) => !x.autopay)
    if (b.bills.length) lines.push(`Bills this week: ${list(b.bills.map((x) => `${x.label} ${money(x.amount, currency)} ${x.date === b.date ? 'today' : nice(x.date)}`), 2)}${manual.length < b.bills.length ? ` (${b.bills.length - manual.length} on autopay)` : ''}`)
    if (b.habitsPlanned) lines.push(`Habits: ${b.habitsPlanned} for today`)
    if (!lines.length) lines.push('Nothing planned. A good day to get ahead.')
    return { title: 'Your day', body: lines.join('\n') }
  }
  const later = b.timed.filter((t) => !t.done && (t.end ?? 0) > nowMin)
  const due = b.dueToday.filter((t) => !t.done)
  if (later.length) lines.push(`Still scheduled: ${list(later.map((t) => `${niceTime(t.time)} ${t.title}`))}`)
  if (due.length) lines.push(`Not done yet: ${list(due.map((t) => t.title))}`)
  if (b.habitsLeft.length) lines.push(`Habits left: ${list(b.habitsLeft.map((h) => h.name))}`)
  if (!lines.length) return null
  return { title: "What's left today", body: lines.join('\n') }
}

/** "3 days ago" style helper used by the brief card. */
export const daysLate = (date: string | undefined, ref = today()) => (date ? diffDays(date, ref) : 0)
