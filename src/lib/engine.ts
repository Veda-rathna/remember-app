// Scheduling engine: the rules from PRD section 13, as pure functions.
import { addDays, addInterval, diffDays, minDate, nice, parse, today } from './dates.js'
import { budgetInfo, paceOver } from './finance.js'
import { effectiveDue, niceStamp, niceTime, pausedPlanIds, stepRecurrence } from './schedule.js'
import { expenseShares, ME } from './ledger.js'
import { isParked } from './taskflow.js'
import { waitingItems } from './waiting.js'
import type {
  Asset, AppNotification, Completion, ItemKind, Renewal, Schedule, State, Subscription, Task,
} from './types.js'

export type Status = 'overdue' | 'due' | 'soon' | 'ok' | 'none'

export const uid = () =>
  (crypto.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36))

/* ---------- Tasks ---------- */

export function taskStatus(t: Task, ref = today(), now: Date = new Date()): Status {
  if (t.status !== 'active' || !t.dueDate) return 'none'
  const due = effectiveDue(t)!
  const n = diffDays(ref, due)
  if (n < 0) return 'overdue'
  // a deadline with a time that has passed today is overdue already
  if (n === 0 && t.deadline?.includes('T') && ref === today(now)) {
    const hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
    if (t.deadline.slice(11, 16) < hm) return 'overdue'
  }
  if (n === 0) return 'due'
  if (n <= Math.max(3, ...t.reminders)) return 'soon'
  return 'ok'
}

/**
 * Complete a task (or skip an occurrence). For recurring tasks the same row advances
 * to its next occurrence; missed occurrences are caught up to the first one on or after today.
 */
export function completeTask(t: Task, doneDate = today(), extra: Partial<Completion> = {}): Task {
  const due = t.dueDate ?? doneDate
  const c: Completion = { id: uid(), dueDate: due, doneDate, ...extra }
  if (!t.recurrence) {
    return { ...t, status: 'done', snoozedUntil: undefined, history: [c, ...t.history] }
  }
  const r = t.recurrence
  let next: string
  let missed = 0
  if (r.anchor === 'completion') {
    next = stepRecurrence(doneDate, { ...r, anchorDay: undefined })
  } else {
    next = stepRecurrence(due, r)
    while (next < doneDate) {
      missed++
      next = stepRecurrence(next, r)
    }
  }
  if (missed) c.missed = missed
  // a deadline moves with its occurrence
  const deadline = t.deadline ? shiftStamp(t.deadline, diffDays(due, next)) : undefined
  const steps = t.steps?.map((x) => ({ ...x, done: false })) // steps start over for the next time
  return { ...t, ...(steps ? { steps } : {}), dueDate: next, deadline, snoozedUntil: undefined, history: [c, ...t.history] }
}

/** Undo the latest completion: restore the previous due date and status. */
export function undoComplete(t: Task): Task {
  const [last, ...rest] = t.history
  if (!last) return t
  const deadline = t.deadline && t.dueDate ? shiftStamp(t.deadline, diffDays(t.dueDate, last.dueDate)) : t.deadline
  return { ...t, status: 'active', dueDate: last.dueDate, deadline, history: rest }
}

/** Shift a 'YYYY-MM-DD' or 'YYYY-MM-DDTHH:mm' stamp by n days. */
export function shiftStamp(s: string, n: number): string {
  return addDays(s.slice(0, 10), n) + s.slice(10)
}

/* ---------- Assets & maintenance ---------- */

export function latestReading(a?: Asset) {
  if (!a || !a.readings.length) return undefined
  return [...a.readings].sort((x, y) => (x.date === y.date ? x.value - y.value : x.date < y.date ? -1 : 1)).at(-1)
}

/** Average units per day from readings in the last 90 days (needs 2 readings 7+ days apart). */
export function dailyUsage(a: Asset | undefined, ref = today()): number | null {
  if (!a) return null
  const from = addDays(ref, -90)
  let rs = [...a.readings].filter((r) => r.date >= from).sort((x, y) => (x.date < y.date ? -1 : 1))
  // Only use readings after the last meter reset.
  const resetIdx = rs.map((r) => !!r.reset).lastIndexOf(true)
  if (resetIdx > 0) rs = rs.slice(resetIdx)
  if (rs.length < 2) {
    const all = [...a.readings].sort((x, y) => (x.date < y.date ? -1 : 1))
    if (all.length < 2) return null
    rs = all.slice(-2)
  }
  const first = rs[0]
  const last = rs.at(-1)!
  const days = diffDays(first.date, last.date)
  if (days < 7 || last.value <= first.value) return null
  return (last.value - first.value) / days
}

export interface MaintInfo {
  lastDate: string
  lastReading?: number
  dueDate: string | null
  dueReading: number | null
  currentReading?: number
  remainingUnits: number | null
  estDate: string | null
  effectiveDate: string | null
  status: Status
}

export function maintInfo(s: Schedule, a: Asset | undefined, ref = today()): MaintInfo {
  const rec = [...s.records].sort((x, y) => (x.date < y.date ? 1 : -1))[0]
  const lastDate = rec?.date ?? s.baselineDate
  const lastReading = rec?.reading ?? s.baselineReading
  const dueDate = s.timeEvery && s.timeUnit ? addInterval(lastDate, s.timeEvery, s.timeUnit) : null
  const dueReading = s.meterEvery && lastReading !== undefined ? lastReading + s.meterEvery : null
  const cur = latestReading(a)
  const currentReading = cur?.value
  let remainingUnits: number | null = null
  let estDate: string | null = null
  if (dueReading !== null) {
    const base = currentReading ?? lastReading ?? 0
    remainingUnits = dueReading - base
    const rate = dailyUsage(a, ref)
    if (rate && rate > 0) {
      const from = cur?.date ?? lastDate
      estDate = addDays(from, Math.max(0, Math.floor(remainingUnits / rate)))
    }
  }
  const effectiveDate = minDate(dueDate, estDate)
  let status: Status = 'ok'
  const soonDays = Math.max(7, s.reminderDays)
  const soonUnits = s.reminderUnits ?? (s.meterEvery ? s.meterEvery * 0.1 : 0)
  if ((dueDate && dueDate < ref) || (remainingUnits !== null && remainingUnits < 0)) status = 'overdue'
  else if ((dueDate && dueDate === ref) || (remainingUnits !== null && remainingUnits === 0)) status = 'due'
  else if (
    (effectiveDate && diffDays(ref, effectiveDate) <= soonDays) ||
    (remainingUnits !== null && remainingUnits <= soonUnits)
  ) status = 'soon'
  if (!dueDate && dueReading === null) status = 'none'
  return { lastDate, lastReading, dueDate, dueReading, currentReading, remainingUnits, estDate, effectiveDate, status }
}

export type ReadingCheck = { ok: true } | { ok: false; reason: 'lower' | 'jump'; message: string }

export function checkReading(a: Asset, date: string, value: number): ReadingCheck {
  const prev = [...a.readings].filter((r) => r.date <= date).sort((x, y) => (x.date < y.date ? -1 : 1)).at(-1)
  if (!prev) return { ok: true }
  if (value < prev.value)
    return { ok: false, reason: 'lower', message: `This is lower than the last reading (${prev.value} on ${prev.date}). Was the meter reset or replaced?` }
  const days = Math.max(1, diffDays(prev.date, date))
  const limit = a.meterUnit === 'hours' ? 24 : 1000
  if ((value - prev.value) / days > limit)
    return { ok: false, reason: 'jump', message: `That is ${Math.round((value - prev.value) / days)} ${a.meterUnit ?? 'units'} per day since the last reading. Please confirm it is correct.` }
  return { ok: true }
}

/* ---------- Subscriptions ---------- */

export function subDue(s: Subscription): string | null {
  if (s.status === 'cancelled' || s.status === 'paused') return null
  if (s.status === 'trial' && s.trialEnds) return s.trialEnds
  return s.nextRenewal
}

export function subStatus(s: Subscription, ref = today()): Status {
  const d = subDue(s)
  if (!d) return 'none'
  const n = diffDays(ref, d)
  if (n < 0) return 'overdue'
  if (n === 0) return 'due'
  if (n <= Math.max(3, ...s.reminders)) return 'soon'
  return 'ok'
}

export function renewSub(s: Subscription, on = today()): Subscription {
  const next = addInterval(s.nextRenewal, s.cycleEvery, s.cycleUnit, s.anchorDay)
  return {
    ...s,
    status: 'active',
    trialEnds: undefined,
    nextRenewal: next,
    snoozedUntil: undefined,
    payments: [{ id: uid(), date: on, amount: s.amount }, ...s.payments],
  }
}

export function monthlyEquivalent(s: Subscription): number {
  const perDay = { day: 1, week: 7, month: 30.4375, year: 365.25 }[s.cycleUnit] * s.cycleEvery
  return (s.amount / perDay) * 30.4375
}

/* ---------- Renewals ---------- */

/** Days until it expires (negative = already expired) and whether it is within its longest reminder window. */
export function renewalStatus(r: Pick<Renewal, 'expires' | 'reminders'>, ref = today()): { days: number; state: 'expired' | 'soon' | 'ok' } {
  const days = diffDays(ref, r.expires)
  if (days < 0) return { days, state: 'expired' }
  const window = Math.max(0, ...(r.reminders ?? []))
  return { days, state: days <= window ? 'soon' : 'ok' }
}

const renewalTitle = (title: string, days: number) =>
  days < 0 ? `${title} expired` : days === 0 ? `${title} expires today` : `${title} expires in ${days} day${days === 1 ? '' : 's'}`

const hasWarrantyRenewal = (st: State, assetId: string) => (st.renewals ?? []).some((r) => r.id === `warranty-${assetId}`)

/* ---------- Unified items for the dashboard ---------- */

export interface Item {
  key: string
  kind: ItemKind
  id: string
  title: string
  detail: string
  date: string | null
  status: Status
  snoozedUntil?: string
  priority?: string
  amount?: number
}

const rank: Record<Status, number> = { overdue: 0, due: 1, soon: 2, ok: 3, none: 4 }

export function allItems(st: State, ref = today()): Item[] {
  const out: Item[] = []
  const assetById = new Map(st.assets.map((a) => [a.id, a]))
  const paused = pausedPlanIds(st)
  const planName = new Map((st.plans ?? []).map((p) => [p.id, p.name]))
  for (const t of st.tasks) {
    if (t.status !== 'active' || !t.dueDate || (t.planId && paused.has(t.planId)) || isParked(t, st.tasks)) continue
    out.push({
      key: `task:${t.id}`, kind: 'task', id: t.id, title: t.title,
      detail: [t.planId ? `Plan: ${planName.get(t.planId) ?? 'Plan'}` : t.assetId ? assetById.get(t.assetId)?.name ?? 'Task' : t.recurrence ? 'Recurring task' : 'Task',
        niceTime(t.dueTime), t.deadline ? `deadline ${niceStamp(t.deadline)}` : ''].filter(Boolean).join(' · '),
      date: t.dueDate, status: taskStatus(t, ref), snoozedUntil: t.snoozedUntil, priority: t.priority,
    })
  }
  out.push(...waitingItems(st, ref))
  for (const s of st.schedules) {
    const a = assetById.get(s.assetId)
    const m = maintInfo(s, a, ref)
    if (m.status === 'none') continue
    const parts: string[] = []
    if (m.remainingUnits !== null && a?.meterUnit)
      parts.push(m.remainingUnits < 0 ? `${Math.abs(Math.round(m.remainingUnits))} ${a.meterUnit} over` : `${Math.round(m.remainingUnits)} ${a.meterUnit} left`)
    out.push({
      key: `maintenance:${s.id}`, kind: 'maintenance', id: s.id, title: `${s.title}`,
      detail: [a?.name ?? 'Asset', ...parts].join(' · '),
      date: m.effectiveDate, status: m.status, snoozedUntil: s.snoozedUntil,
    })
  }
  for (const s of st.subscriptions) {
    const d = subDue(s)
    if (!d) continue
    out.push({
      key: `subscription:${s.id}`, kind: 'subscription', id: s.id,
      title: s.status === 'trial' ? `${s.name} trial ends` : `${s.name} renews`,
      detail: 'Subscription', date: d, status: subStatus(s, ref), snoozedUntil: s.snoozedUntil, amount: s.amount,
    })
  }
  for (const a of st.assets) {
    if (!a.warrantyUntil || st.settings.dismissedWarranty.includes(a.id) || hasWarrantyRenewal(st, a.id)) continue
    const n = diffDays(ref, a.warrantyUntil)
    if (n < -30) continue
    out.push({
      key: `warranty:${a.id}`, kind: 'warranty', id: a.id, title: `${a.name} warranty ${n < 0 ? 'ended' : 'ends'}`,
      detail: 'Warranty', date: a.warrantyUntil,
      status: n < 0 ? 'overdue' : n === 0 ? 'due' : n <= 30 ? 'soon' : 'ok',
    })
  }
  for (const r of st.renewals ?? []) {
    if (r.notRenewing) continue
    const rs = renewalStatus(r, ref)
    if (rs.days < -30) continue
    out.push({
      key: `renewal:${r.id}`, kind: 'renewal', id: r.id, title: renewalTitle(r.title, rs.days),
      detail: 'Renewal', date: r.expires, snoozedUntil: r.snoozedUntil, amount: r.cost,
      status: rs.state === 'expired' ? 'overdue' : rs.days === 0 ? 'due' : rs.state === 'soon' ? 'soon' : 'ok',
    })
  }
  for (const i of st.incomes ?? []) {
    if (!i.active || !i.nextDate) continue
    const n = diffDays(ref, i.nextDate)
    if (n > 7) continue
    out.push({
      key: `income:${i.id}`, kind: 'income', id: i.id, title: `${i.name} expected`, detail: 'Income',
      date: i.nextDate, status: n < 0 ? 'overdue' : n === 0 ? 'due' : 'soon', snoozedUntil: i.snoozedUntil, amount: i.amount,
    })
  }
  for (const b of st.budgets ?? []) {
    const info = budgetInfo(st, b, ref)
    if (!inWindow(ref, info.range)) continue
    if (info.state === 'ok') {
      if (paceOver(info, ref) && info.pct < (b.warnAt ?? 0.8))
        out.push({ key: `budget:${b.id}`, kind: 'budget', id: b.id, title: `${b.name}: spending too fast`, detail: `Budget · ${info.daysLeft} days left`, date: null, status: 'soon' })
      continue
    }
    out.push({
      key: `budget:${b.id}`, kind: 'budget', id: b.id,
      title: info.state === 'over' ? `${b.name} budget exceeded` : `${b.name} budget ${Math.round(info.pct * 100)}% used`,
      detail: `Budget · ${info.daysLeft} days left`, date: null, status: info.state === 'over' ? 'overdue' : 'soon',
    })
  }
  return out.sort((x, y) => rank[x.status] - rank[y.status] || (x.date ?? '9') .localeCompare(y.date ?? '9'))
}

const inWindow = (d: string, r: { from: string; to: string }) => d >= r.from && d <= r.to

export function needsAttention(items: Item[], ref = today()): Item[] {
  const horizon = addDays(ref, 7)
  return items.filter(
    (i) => (!i.snoozedUntil || i.snoozedUntil <= ref) &&
      (i.status === 'overdue' || i.status === 'due' || i.status === 'soon' || (i.date !== null && i.date <= horizon)) &&
      i.kind !== 'budget',
  )
}

/* ---------- Reminder engine (client side for the MVP) ---------- */

/**
 * Generate notifications that are due now. Every reminder has a dedupe key
 * (item + occurrence + offset) so it fires at most once, even after missed days.
 */
export function generateNotifications(st: State, ref = today(), nowIso = new Date().toISOString()): AppNotification[] {
  const seen = new Set(st.notifications.map((n) => n.key))
  const fresh: AppNotification[] = []
  const push = (key: string, kind: ItemKind, id: string, title: string, body: string) => {
    if (seen.has(key)) return
    seen.add(key)
    fresh.push({ id: uid(), key, ref: { kind, id }, title, body, createdAt: nowIso, read: false })
  }
  const offsetsFire = (due: string, offsets: number[], cb: (o: number) => void) => {
    // Only the most recent eligible offset fires, so a user returning after a week gets one nudge, not three.
    const eligible = offsets.filter((o) => diffDays(ref, due) <= o).sort((a, b) => a - b)
    if (eligible.length) cb(eligible[0])
  }
  const paused = pausedPlanIds(st)
  for (const t of st.tasks) {
    if (t.status !== 'active' || !t.dueDate || isParked(t, st.tasks) || (t.planId && paused.has(t.planId))) continue
    const due = effectiveDue(t)!
    if (due < ref) {
      const over = diffDays(due, ref)
      const step = over >= 7 ? 7 : over >= 3 ? 3 : 1
      push(`task:${t.id}:${due}:over${step}`, 'task', t.id, `Overdue: ${t.title}`, `Was due ${over} day${over > 1 ? 's' : ''} ago`)
    } else {
      offsetsFire(due, t.reminders, (o) =>
        push(`task:${t.id}:${due}:${o}`, 'task', t.id, t.title, o === 0 || due === ref ? 'Due today' : `Due in ${diffDays(ref, due)} days`))
    }
  }
  for (const w of waitingItems(st, ref)) push(`${w.key}:${w.date}`, 'task', w.id, w.title, w.detail)
  const assetById = new Map(st.assets.map((a) => [a.id, a]))
  for (const s of st.schedules) {
    const a = assetById.get(s.assetId)
    const m = maintInfo(s, a, ref)
    const occ = `${m.lastDate}`
    if (m.status === 'overdue') push(`mnt:${s.id}:${occ}:over`, 'maintenance', s.id, `Overdue: ${s.title}`, `${a?.name ?? ''} needs service`)
    else if (m.status === 'due' || m.status === 'soon') {
      const why = m.remainingUnits !== null && a?.meterUnit ? `${Math.max(0, Math.round(m.remainingUnits))} ${a.meterUnit} left` : (m.effectiveDate ? `Due ${nice(m.effectiveDate)}` : 'Due')
      push(`mnt:${s.id}:${occ}:soon`, 'maintenance', s.id, `${s.title} coming up`, `${a?.name ?? ''} · ${why}`)
    }
  }
  for (const s of st.subscriptions) {
    const due = subDue(s)
    if (!due) continue
    if (due < ref) push(`sub:${s.id}:${due}:over`, 'subscription', s.id, `${s.name}: renewal date passed`, 'Mark it renewed or cancelled')
    else
      offsetsFire(due, s.status === 'trial' ? [1, 3] : s.reminders, (o) =>
        push(`sub:${s.id}:${due}:${o}`, 'subscription', s.id,
          s.status === 'trial' ? `${s.name} trial ends soon` : `${s.name} renews soon`,
          s.status === 'trial' ? `Trial ends ${due}. Keep or cancel?` : `${s.amount} due on ${due}`))
  }
  for (const b of st.budgets ?? []) {
    const info = budgetInfo(st, b, ref)
    if (!inWindow(ref, info.range)) continue
    const warnAt = b.warnAt ?? 0.8
    if (info.pct >= 1) push(`bud:${b.id}:${info.range.from}:100`, 'budget', b.id, `${b.name} budget exceeded`, `Spent ${Math.round(info.spent)} of ${Math.round(info.limit)}`)
    else if (info.pct >= warnAt) push(`bud:${b.id}:${info.range.from}:${Math.round(warnAt * 100)}`, 'budget', b.id, `${b.name} budget ${Math.round(info.pct * 100)}% used`, `${Math.round(info.left)} left for ${info.daysLeft} days`)
    else if (paceOver(info, ref)) push(`bud:${b.id}:${info.range.from}:pace`, 'budget', b.id, `${b.name}: spending too fast`, `At this pace you'll spend ${Math.round(info.projected)} of ${Math.round(info.limit)}`)
  }
  for (const i of st.incomes ?? []) {
    if (i.active && i.nextDate && i.nextDate <= ref) push(`inc:${i.id}:${i.nextDate}`, 'income', i.id, `${i.name} due today`, 'Mark it received when it arrives')
  }
  for (const r of st.renewals ?? []) {
    if (r.notRenewing || (r.snoozedUntil && r.snoozedUntil > ref)) continue
    const n = diffDays(ref, r.expires)
    if (n < 0) { push(`ren:${r.id}:${r.expires}:expired`, 'renewal', r.id, renewalTitle(r.title, n), `Expired ${r.expires}`); continue }
    offsetsFire(r.expires, r.reminders ?? [], (o) =>
      push(`ren:${r.id}:${r.expires}:${o}`, 'renewal', r.id, renewalTitle(r.title, n), `Expires ${r.expires}`))
  }
  for (const a of st.assets) {
    if (!a.warrantyUntil || st.settings.dismissedWarranty.includes(a.id) || hasWarrantyRenewal(st, a.id)) continue
    const n = diffDays(ref, a.warrantyUntil)
    if (n >= 0 && n <= 30) push(`war:${a.id}:${a.warrantyUntil}`, 'warranty', a.id, `${a.name} warranty ends soon`, `Ends ${a.warrantyUntil}`)
  }
  const back = backupDue(st, ref)
  if (back !== null) push(`backup:${ref.slice(0, 7)}`, 'backup', 'settings', 'Download a backup', `It has been ${back} days since your last backup.`)
  return fresh
}

/** Days since the last backup or export, when a reminder is due; otherwise null. */
export function backupDue(st: State, ref = today()): number | null {
  const every = st.settings.backupEvery ?? 30
  if (every <= 0) return null
  const hasData = !!(st.tasks.length || st.assets.length || st.subscriptions.length || st.incomes?.length || st.manualExpenses?.length || st.budgets?.length ||
    st.savingsGoals?.length || st.people?.length || st.groups?.length || st.trades?.length || st.renewals?.length || st.accounts?.length || st.habits?.length || st.goals?.length)
  if (!hasData) return null
  // only people who have saved a copy before are reminded; the date is the newest of backup and export
  const since = [st.settings.lastBackup, st.settings.lastExport].filter(Boolean).sort().at(-1)
  if (!since) return null
  const n = diffDays(since, ref)
  return n >= every ? n : null
}

export function visibleNotifications(ns: AppNotification[], nowIso = new Date().toISOString()) {
  return ns.filter((n) => !n.snoozedUntil || n.snoozedUntil <= nowIso)
}

/* ---------- Money ---------- */

export interface Expense {
  date: string
  amount: number
  label: string
  categoryId?: string
  source: 'task' | 'service' | 'subscription' | 'manual' | 'group'
  id?: string
}

export function expenses(st: State): Expense[] {
  const out: Expense[] = []
  for (const t of st.tasks)
    for (const c of t.history)
      if (c.cost) out.push({ date: c.doneDate, amount: c.cost, label: t.title, categoryId: t.categoryId, source: 'task' })
  const assetById = new Map(st.assets.map((a) => [a.id, a]))
  for (const s of st.schedules)
    for (const r of s.records)
      if (r.cost) {
        const a = assetById.get(s.assetId)
        out.push({ date: r.date, amount: r.cost, label: `${s.title} · ${a?.name ?? ''}`, categoryId: a?.categoryId, source: 'service' })
      }
  for (const s of st.subscriptions)
    for (const p of s.payments)
      out.push({ date: p.date, amount: p.amount, label: s.name, categoryId: s.categoryId, source: 'subscription' })
  for (const m of st.manualExpenses ?? [])
    out.push({ date: m.date, amount: m.amount, label: m.note || 'Expense', categoryId: m.categoryId, source: 'manual', id: m.id })
  // your own share of shared-group spending (trips), when the group counts it
  for (const g of st.groups ?? []) {
    if (!g.countMyShare) continue
    const ids = g.members.map((m) => m.id)
    for (const x of g.expenses) {
      const mine = expenseShares(x, ids)[ME]
      if (mine) out.push({ date: x.date, amount: mine, label: `${x.title} · ${g.name}`, categoryId: g.categoryId, source: 'group', id: x.id })
    }
  }
  return out.sort((a, b) => (a.date < b.date ? 1 : -1))
}

export function upcomingObligations(st: State, days = 30, ref = today()) {
  const end = addDays(ref, days)
  const rows: { date: string; label: string; amount: number }[] = []
  for (const s of st.subscriptions) {
    if (s.status === 'cancelled' || s.status === 'paused') continue
    let d = s.status === 'trial' && s.trialEnds ? s.trialEnds : s.nextRenewal
    let guard = 0
    while (d <= end && guard++ < 60) {
      if (d >= ref) rows.push({ date: d, label: s.name, amount: s.amount })
      d = addInterval(d, s.cycleEvery, s.cycleUnit, s.anchorDay)
    }
  }
  return rows.sort((a, b) => (a.date < b.date ? -1 : 1))
}

export function anchorDayOf(date: string) {
  return parse(date)[2]
}
