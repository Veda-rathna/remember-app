// Daily brief: the morning summary and the evening "what's left" nudge.
// Pure, so the server can build the same text for push notifications.
import { addDays, diffDays, nice, today } from './dates.js'
import { buildEvents } from './calendar.js'
import { taskStatus, upcomingObligations } from './engine.js'
import { budgetInfo, expectedIncome, incomeIn, paceOver, periodRange, spentIn } from './finance.js'
import { nudgeArea } from './balance.js'
import { goalProgress } from './goals.js'
import { doneOn, plannedOn } from './habits.js'
import { fromMin, niceTime, occurrences, pausedPlanIds } from './schedule.js'
import { isParked } from './taskflow.js'
import type { State } from './types.js'

export interface BriefItem { id: string; title: string; time?: string; end?: number; done?: boolean; date?: string }
export interface BriefBill { id: string; label: string; date: string; amount: number; autopay: boolean }
export interface BriefMoney { income: number; incomeExpected: number; spent: number; billsLeft: number; left: number; hasIncome: boolean; perDay?: number }
export interface BriefBudget { id: string; name: string; pct: number; left: number; state: 'warn' | 'over' | 'pace' }
export interface BriefRenewal { id: string; title: string; expires: string; days: number }
export interface BriefGoal { id: string; name: string; overall: number }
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
  money: BriefMoney
  budgets: BriefBudget[]
  renewals: BriefRenewal[]
  goal?: BriefGoal
  /** L3: a life area with nothing done lately (days 0 = never) */
  nudge?: { areaId: string; name: string; days: number }
}

/** Bills, subscription renewals and amount tasks still due from ref to a last day (overdue amount tasks included). */
function billsBetween(st: State, ref: string, end: string): BriefBill[] {
  const subs = new Map(st.subscriptions.map((s) => [s.name, s]))
  const bills: BriefBill[] = upcomingObligations(st, Math.max(0, diffDays(ref, end)), ref).map((o) => {
    const s = subs.get(o.label)
    return { id: s?.id ?? o.label, label: o.label, date: o.date, amount: o.amount, autopay: !!s?.autopay }
  })
  for (const t of st.tasks) {
    if (t.status !== 'active' || !t.amount) continue
    for (const d of occurrences(t, ref, end)) bills.push({ id: t.id, label: t.title, date: d, amount: t.amount, autopay: !!t.autopay })
    if (t.dueDate && t.dueDate < ref) bills.push({ id: t.id, label: t.title, date: t.dueDate, amount: t.amount, autopay: !!t.autopay })
  }
  return bills.sort((a, b) => a.date.localeCompare(b.date))
}

function moneyBrief(st: State, ref: string): BriefMoney {
  const month = periodRange('month', ref)
  const received = incomeIn(st, month).reduce((n, p) => n + p.amount, 0)
  const incomeExpected = expectedIncome(st, month).reduce((n, p) => n + p.amount, 0)
  const income = received + incomeExpected
  const spent = spentIn(st, month).reduce((n, e) => n + e.amount, 0)
  const billsLeft = billsBetween(st, ref, month.to).reduce((n, b) => n + b.amount, 0)
  const all = st.budgets.find((b) => b.period === 'month' && !b.categoryId)
  const out: BriefMoney = { income, incomeExpected, spent, billsLeft, left: income - spent - billsLeft, hasIncome: income > 0 }
  if (all) out.perDay = budgetInfo(st, all, ref).perDay
  return out
}

function budgetsBrief(st: State, ref: string): BriefBudget[] {
  const rows: BriefBudget[] = []
  for (const b of st.budgets) {
    const i = budgetInfo(st, b, ref)
    const state = i.state === 'over' ? 'over' : i.state === 'warn' ? 'warn' : paceOver(i, ref) ? 'pace' : null
    if (state) rows.push({ id: b.id, name: b.name, pct: Math.round(i.pct * 100), left: i.left, state })
  }
  const rank = { over: 0, warn: 1, pace: 2 }
  return rows.sort((a, b) => rank[a.state] - rank[b.state] || b.pct - a.pct).slice(0, 3)
}

function renewalsBrief(st: State, ref: string): BriefRenewal[] {
  return (st.renewals ?? []).filter((r) => !r.notRenewing && diffDays(ref, r.expires) <= 30)
    .sort((a, b) => a.expires.localeCompare(b.expires)).slice(0, 3)
    .map((r) => ({ id: r.id, title: r.title, expires: r.expires, days: diffDays(ref, r.expires) }))
}

function goalBrief(st: State, ref: string): BriefGoal | undefined {
  const open = (st.goals ?? []).filter((g) => !g.done)
  if (!open.length) return undefined
  const dated = open.filter((g) => g.targetDate).sort((a, b) => a.targetDate!.localeCompare(b.targetDate!))
  const g = dated.find((x) => x.targetDate! >= ref) ?? dated[0] ?? open.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]
  return { id: g.id, name: g.name, overall: goalProgress(st, g, ref).overall }
}

export function dailyBrief(st: State, ref = today()): Brief {
  const evs = buildEvents(st, ref, ref, ref, { showDone: true }).filter((e) => e.kind === 'task')
  const timed = evs.filter((e) => e.start !== undefined)
    .map((e) => ({ id: e.refId, title: e.title, time: fromMin(e.start!), end: e.end, done: !!e.done }))
  const dueToday = evs.filter((e) => e.start === undefined).map((e) => ({ id: e.refId, title: e.title, done: !!e.done }))
  const paused = pausedPlanIds(st)
  const overdue = st.tasks.filter((t) => !(t.planId && paused.has(t.planId)) && !isParked(t, st.tasks) && taskStatus(t, ref) === 'overdue')
    .map((t) => ({ id: t.id, title: t.title, date: t.dueDate })).sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''))
  const bills = billsBetween(st, ref, addDays(ref, 7))
  const live = (st.habits ?? []).filter((h) => !h.archived && plannedOn(h, ref))
  const doneToday = st.tasks.reduce((n, t) => n + t.history.filter((h) => !h.skipped && h.doneDate === ref).length, 0)
  const focusMin = (st.focusSessions ?? []).filter((s) => today(new Date(s.start)) === ref).reduce((n, s) => n + s.minutes, 0)
  return {
    date: ref, timed, dueToday, overdue, bills,
    habitsLeft: live.filter((h) => !doneOn(h, ref)).map((h) => ({ id: h.id, name: h.name })),
    habitsPlanned: live.length, doneToday, focusMin,
    money: moneyBrief(st, ref), budgets: budgetsBrief(st, ref), renewals: renewalsBrief(st, ref), goal: goalBrief(st, ref),
    nudge: nudgeArea(st, ref),
  }
}

/** L3: the nudge sentence, shared by the morning summary and Home. */
export const nudgeText = (n: { name: string; days: number }) => `${n.name}: ${n.days > 0 ? `nothing done in ${n.days} day${n.days === 1 ? '' : 's'}` : 'nothing done yet'}. Add one small step?`

const list = (xs: string[], max = 3) => xs.slice(0, max).join(', ') + (xs.length > max ? ` and ${xs.length - max} more` : '')
const money = (n: number, cur = 'INR') => { try { return new Intl.NumberFormat('en-IN', { style: 'currency', currency: cur, maximumFractionDigits: 0 }).format(n) } catch { return String(n) } }

/** Notification text. Evening returns null when nothing is left. */
export function briefText(b: Brief, kind: 'morning' | 'evening', nowMin = 18 * 60, currency = 'INR', showMoney = true): { title: string; body: string } | null {
  const lines: string[] = []
  if (kind === 'morning') {
    const todo = b.timed.filter((t) => !t.done)
    if (todo.length) lines.push(`${todo.length} scheduled: ${list(todo.map((t) => `${niceTime(t.time)} ${t.title}`))}`)
    const due = b.dueToday.filter((t) => !t.done)
    if (due.length) lines.push(`${due.length} due today: ${list(due.map((t) => t.title))}`)
    if (b.overdue.length) lines.push(`${b.overdue.length} overdue: ${list(b.overdue.map((t) => t.title), 2)}`)
    const manual = b.bills.filter((x) => !x.autopay)
    if (b.bills.length) lines.push(`Bills this week: ${list(b.bills.map((x) => `${x.label} ${money(x.amount, currency)} ${x.date === b.date ? 'today' : nice(x.date)}`), 2)}${manual.length < b.bills.length ? ` (${b.bills.length - manual.length} on autopay)` : ''}`)
    if (showMoney && (b.money.hasIncome || b.money.spent > 0)) lines.push(b.money.hasIncome ? `Money left this month: ${money(b.money.left, currency)}` : `Spent this month: ${money(b.money.spent, currency)}`)
    const bud = b.budgets.find((x) => x.state !== 'pace') ?? b.budgets[0]
    if (bud) lines.push(bud.state === 'over' ? `${bud.name} budget is over the limit` : bud.state === 'pace' ? `${bud.name} budget is on pace to run over` : `${bud.name} budget ${bud.pct}% used`)
    const ren = b.renewals[0]
    if (ren) lines.push(ren.days < 0 ? `${ren.title} expired ${-ren.days} day${ren.days === -1 ? '' : 's'} ago` : ren.days === 0 ? `${ren.title} expires today` : `${ren.title} expires in ${ren.days} day${ren.days === 1 ? '' : 's'}`)
    if (b.habitsPlanned) lines.push(`Habits: ${b.habitsPlanned} for today`)
    if (lines.length > (b.nudge ? 3 : 4)) lines.length = b.nudge ? 3 : 4
    if (b.nudge) lines.push(nudgeText(b.nudge))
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
