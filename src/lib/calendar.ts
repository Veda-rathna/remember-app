// Calendar model: turns tasks, subscriptions, income, maintenance and warranties
// and timed habits into dated events, lays timed events out side by side, and parses quick-add text.
import { addDays, addInterval, diffDays, fmt, parse, today, type Unit } from './dates.js'
import { maintInfo, subDue, taskStatus, type Status } from './engine.js'
import { doneOn } from './habits.js'
import { DEFAULT_DURATION, HABIT_DURATION, habitDates, occurrences, pausedPlanIds, toMin } from './schedule.js'
import type { ItemKind, Priority, Recurrence, State, Task } from './types.js'

export type CalView = 'day' | '3day' | 'week' | 'month' | 'year' | 'agenda'

/** What an event comes from: an app item, or a habit with a set time. */
export type CalKind = ItemKind | 'habit'

export interface CalEvent {
  key: string
  kind: CalKind
  refId: string
  title: string
  date: string
  /** minutes from midnight; undefined = all day */
  start?: number
  end?: number
  color: string
  categoryId?: string
  status: Status
  recurring: boolean
  done?: boolean
  detail?: string
  priority?: Priority
}

export const KIND_COLOR: Record<CalKind, string> = {
  task: '#6fd6ff', habit: '#8c9bff', maintenance: '#ffc15e', subscription: '#b69cff', income: '#6be3b0', warranty: '#9aa8b4', budget: '#ff6b6b', renewal: '#9aa8b4', goal: '#8c9bff', account: '#6be3b0', backup: '#9aa8b4',
}

export const isTimed = (e: CalEvent) => e.start !== undefined

/** Monday of the week containing d. */
export function weekStart(d: string): string {
  const [y, m, dd] = parse(d)
  const wd = new Date(Date.UTC(y, m - 1, dd)).getUTCDay()
  return addDays(d, -((wd + 6) % 7))
}

export function monthStart(d: string) { return d.slice(0, 8) + '01' }

/** ISO week number. */
export function isoWeek(d: string): number {
  const [y, m, dd] = parse(d)
  const t = new Date(Date.UTC(y, m - 1, dd))
  const day = (t.getUTCDay() + 6) % 7
  t.setUTCDate(t.getUTCDate() - day + 3)
  const firstThu = new Date(Date.UTC(t.getUTCFullYear(), 0, 4))
  return 1 + Math.round(((t.getTime() - firstThu.getTime()) / 86400000 - 3 + ((firstThu.getUTCDay() + 6) % 7)) / 7)
}

/** The dates a view shows around the cursor date. */
export function viewRange(view: CalView, cursor: string): { from: string; to: string; days: string[] } {
  const span = (from: string, n: number) => {
    const days = Array.from({ length: n }, (_, i) => addDays(from, i))
    return { from, to: days[days.length - 1], days }
  }
  if (view === 'day') return span(cursor, 1)
  if (view === '3day') return span(cursor, 3)
  if (view === 'week') return span(weekStart(cursor), 7)
  if (view === 'month') return span(weekStart(monthStart(cursor)), 42)
  if (view === 'year') { const y = cursor.slice(0, 4); return { from: `${y}-01-01`, to: `${y}-12-31`, days: [] } }
  return span(cursor, 30)
}

export function stepView(view: CalView, cursor: string, dir: number): string {
  if (view === 'day') return addDays(cursor, dir)
  if (view === '3day') return addDays(cursor, 3 * dir)
  if (view === 'week') return addDays(cursor, 7 * dir)
  if (view === 'month') { const [y, m] = parse(cursor); const t = new Date(Date.UTC(y, m - 1 + dir, 1)); return fmt(t.getUTCFullYear(), t.getUTCMonth() + 1, 1) }
  if (view === 'year') return `${Number(cursor.slice(0, 4)) + dir}-01-01`
  return addDays(cursor, 30 * dir)
}

const project = (start: string | undefined, every: number | undefined, unit: Unit | undefined, from: string, to: string, anchorDay?: number) => {
  if (!start) return []
  if (!every || !unit) return start >= from && start <= to ? [start] : []
  const out: string[] = []
  let d = start
  for (let g = 0; d <= to && g < 500; g++) {
    if (d >= from) out.push(d)
    d = addInterval(d, every, unit, anchorDay)
  }
  return out
}

/** Every event between from and to (inclusive). */
export function buildEvents(st: State, from: string, to: string, ref = today(), opts: { showDone?: boolean; habits?: boolean } = {}): CalEvent[] {
  const out: CalEvent[] = []
  const cat = new Map(st.categories.map((c) => [c.id, c.color]))
  const paused = pausedPlanIds(st)
  const dflt = st.settings.defaultDurationMin ?? DEFAULT_DURATION
  for (const t of st.tasks) {
    if (t.planId && paused.has(t.planId)) continue
    const color = (t.categoryId && cat.get(t.categoryId)) || KIND_COLOR.task
    if (opts.showDone) {
      for (const h of t.history) {
        if (h.skipped || h.dueDate < from || h.dueDate > to) continue
        out.push(taskEvent(t, h.dueDate, color, dflt, 'ok', `done:${h.id}`, true))
      }
    }
    if (t.status !== 'active' || t.someday) continue // Someday ideas have no date to show
    const dates = occurrences(t, from, to)
    const first = taskStatus(t, ref)
    for (const d of dates) {
      const s: Status = d === t.dueDate ? first : d === ref ? 'due' : d < ref ? 'overdue' : 'ok'
      out.push(taskEvent(t, d, color, dflt, s, d))
    }
  }
  for (const s of st.subscriptions) {
    if (s.status === 'cancelled' || s.status === 'paused') continue
    const color = (s.categoryId && cat.get(s.categoryId)) || KIND_COLOR.subscription
    const first = subDue(s)
    const dates = s.status === 'trial' ? (first && first >= from && first <= to ? [first] : []) : project(s.nextRenewal, s.cycleEvery, s.cycleUnit, from, to, s.anchorDay)
    for (const d of dates)
      out.push({ key: `subscription:${s.id}:${d}`, kind: 'subscription', refId: s.id, title: s.status === 'trial' ? `${s.name} trial ends` : `${s.name} renews`,
        date: d, color, categoryId: s.categoryId, status: d < ref ? 'overdue' : d === ref ? 'due' : 'ok', recurring: s.status !== 'trial', detail: 'Subscription' })
  }
  for (const i of st.incomes ?? []) {
    if (!i.active) continue
    for (const d of project(i.nextDate, i.every, i.unit, from, to, i.anchorDay))
      out.push({ key: `income:${i.id}:${d}`, kind: 'income', refId: i.id, title: `${i.name} expected`, date: d, color: KIND_COLOR.income,
        status: d < ref ? 'overdue' : d === ref ? 'due' : 'ok', recurring: !!i.every, detail: 'Income' })
  }
  const assetById = new Map(st.assets.map((a) => [a.id, a]))
  for (const s of st.schedules) {
    const a = assetById.get(s.assetId)
    const m = maintInfo(s, a, ref)
    if (!m.effectiveDate || m.effectiveDate < from || m.effectiveDate > to) continue
    out.push({ key: `maintenance:${s.id}`, kind: 'maintenance', refId: s.id, title: s.title, date: m.effectiveDate,
      color: (a?.categoryId && cat.get(a.categoryId)) || KIND_COLOR.maintenance, status: m.status, recurring: true, detail: a?.name ?? 'Service' })
  }
  for (const a of st.assets) {
    if (!a.warrantyUntil || a.warrantyUntil < from || a.warrantyUntil > to || st.settings.dismissedWarranty.includes(a.id)) continue
    out.push({ key: `warranty:${a.id}`, kind: 'warranty', refId: a.id, title: `${a.name} warranty ends`, date: a.warrantyUntil, color: KIND_COLOR.warranty,
      status: a.warrantyUntil < ref ? 'overdue' : 'ok', recurring: false, detail: 'Warranty' })
  }
  for (const r of st.renewals ?? []) {
    if (r.notRenewing || r.id.startsWith('warranty-') || r.expires < from || r.expires > to) continue
    out.push({ key: `renewal:${r.id}`, kind: 'renewal', refId: r.id, title: `${r.title} expires`, date: r.expires, color: KIND_COLOR.renewal,
      status: r.expires < ref ? 'overdue' : r.expires === ref ? 'due' : 'ok', recurring: false, detail: 'Renewal' })
  }
  // habits with a set time: today and ahead, plus past days that were done (with "show completed")
  if (opts.habits !== false) {
    for (const h of st.habits ?? []) {
      if (!h.time) continue
      const start = toMin(h.time)
      const end = Math.min(24 * 60, start + Math.max(15, h.durationMin ?? HABIT_DURATION))
      for (const d of habitDates(h, from, to)) {
        const done = doneOn(h, d)
        if (done ? !opts.showDone : d < ref) continue
        out.push({ key: `habit:${h.id}:${d}`, kind: 'habit', refId: h.id, title: h.name, date: d, start, end, color: h.color,
          status: done || d > ref ? 'ok' : 'due', recurring: true, done, detail: 'Habit' })
      }
    }
  }
  return out.sort((x, y) => x.date.localeCompare(y.date) || (x.start ?? -1) - (y.start ?? -1) || x.title.localeCompare(y.title))
}

function taskEvent(t: Task, d: string, color: string, dflt: number, status: Status, key: string, done = false): CalEvent {
  const start = t.dueTime ? toMin(t.dueTime) : undefined
  return {
    key: `task:${t.id}:${key}`, kind: 'task', refId: t.id, title: t.title, date: d, start,
    end: start === undefined ? undefined : Math.min(24 * 60, start + Math.max(15, t.durationMin ?? dflt)),
    color, categoryId: t.categoryId, status, recurring: !!t.recurrence, done, priority: t.priority,
  }
}

export interface Placed { ev: CalEvent; col: number; cols: number }

/** Side-by-side layout for overlapping timed events of one day. */
export function layoutDay(evs: CalEvent[]): Placed[] {
  const timed = evs.filter(isTimed).sort((a, b) => a.start! - b.start! || b.end! - a.end!)
  const out: Placed[] = []
  let cluster: Placed[] = []
  let colEnds: number[] = []
  let clusterEnd = -1
  const flush = () => { const n = colEnds.length; for (const p of cluster) p.cols = n; out.push(...cluster); cluster = []; colEnds = [] }
  for (const ev of timed) {
    if (ev.start! >= clusterEnd && cluster.length) flush()
    let col = colEnds.findIndex((end) => end <= ev.start!)
    if (col < 0) { col = colEnds.length; colEnds.push(ev.end!) } else colEnds[col] = ev.end!
    cluster.push({ ev, col, cols: 1 })
    clusterEnd = Math.max(clusterEnd, ev.end!)
  }
  if (cluster.length) flush()
  return out
}

/** Hours to show in a time grid: a comfortable day, widened to fit any event in view. */
export function hourRange(evs: CalEvent[], full: boolean): [number, number] {
  if (full) return [0, 24]
  let lo = 6, hi = 23
  for (const e of evs) if (isTimed(e)) { lo = Math.min(lo, Math.floor(e.start! / 60)); hi = Math.max(hi, Math.ceil(e.end! / 60)) }
  return [Math.max(0, lo), Math.min(24, hi)]
}

/* ---------- Quick add: "Gym tomorrow 7pm 1h every week #Health" ---------- */

export interface QuickAdd {
  title: string
  date?: string
  time?: string
  durationMin?: number
  recurrence?: Recurrence
  category?: string
  priority?: Priority
}

const WD = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const pad = (n: number) => String(n).padStart(2, '0')
const dow = (d: string) => { const [y, m, dd] = parse(d); return new Date(Date.UTC(y, m - 1, dd)).getUTCDay() }
const wdIndex = (w: string) => WD.findIndex((x) => w.startsWith(x))
/** Weekday names and short forms (not words that merely start like one, such as "friend"). */
export const DAY_WORD = 'sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?'
const monIndex = (w: string) => MONTHS.findIndex((x) => w.startsWith(x))

function to24(h: number, min: number, ap?: string) {
  if (ap) { const p = ap.toLowerCase().startsWith('p'); if (h === 12) h = p ? 12 : 0; else if (p) h += 12 }
  return h < 24 && min < 60 ? `${pad(h)}:${pad(min)}` : undefined
}

export function parseQuickAdd(text: string, ref = today(), categories: { id: string; name: string }[] = []): QuickAdd {
  let s = ` ${text.trim()} `
  const q: QuickAdd = { title: '' }
  const take = (re: RegExp, fn: (m: RegExpMatchArray) => boolean | void) => {
    const m = s.match(re)
    if (m && fn(m) !== false) s = s.replace(m[0], ' ')
  }
  // category: #word (matched to an existing category by name)
  take(/\s#([\p{L}\d&-]+)/u, (m) => {
    const k = m[1].toLowerCase()
    const c = categories.find((x) => x.name.toLowerCase() === k || x.name.toLowerCase().startsWith(k) || x.id === k)
    if (c) q.category = c.id
  })
  take(/\s!(urgent|high|low)?(?=\s)/i, (m) => { q.priority = (m[1]?.toLowerCase() as Priority) || 'high' })
  // recurrence
  take(/\s(?:every\s+(?:(\d+)\s+)?(day|week|month|year)s?|(daily|weekly|monthly|yearly))(?=\s)/i, (m) => {
    const word = (m[2] ?? { daily: 'day', weekly: 'week', monthly: 'month', yearly: 'year' }[m[3].toLowerCase() as 'daily']) as Unit
    q.recurrence = { every: Number(m[1] ?? 1), unit: word.toLowerCase() as Unit, anchor: 'schedule' }
  })
  take(/\s(?:every\s+)?weekdays(?=\s)/i, () => { q.recurrence = { every: 1, unit: 'day', anchor: 'schedule', weekdays: [1, 2, 3, 4, 5] } })
  take(new RegExp(`\\severy\\s+(${DAY_WORD})(?=\\s)`, 'i'), (m) => {
    q.recurrence = { every: 1, unit: 'week', anchor: 'schedule' }
    const w = wdIndex(m[1].toLowerCase())
    q.date = addDays(ref, (w - dow(ref) + 7) % 7)
  })
  // time range: 7-9pm, 10:00-11:30, 7pm-8:30pm
  take(/\s(?:at\s+|from\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*(?:-|–|to)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?(?=\s)/i, (m) => {
    const ap2 = m[6], ap1 = m[3] ?? ap2
    const a = to24(Number(m[1]), Number(m[2] ?? 0), ap1), b = to24(Number(m[4]), Number(m[5] ?? 0), ap2)
    if (!a || !b || (!m[2] && !m[3] && !m[6] && !m[5])) return false
    q.time = a
    q.durationMin = ((toMin(b) - toMin(a)) + 1440) % 1440 || 60
  })
  // single time: 7pm, 7:30 am, 19:00, at 7, noon
  if (!q.time) {
    take(/\s(noon|midnight)(?=\s)/i, (m) => { q.time = m[1].toLowerCase() === 'noon' ? '12:00' : '00:00' })
    take(/\s(?:at\s+)?(\d{1,2}):(\d{2})\s*(am|pm)?(?=\s)/i, (m) => { const t = to24(Number(m[1]), Number(m[2]), m[3]); if (!t) return false; q.time = t })
    take(/\s(?:at\s+)?(\d{1,2})\s*(am|pm)(?=\s)/i, (m) => { const t = to24(Number(m[1]), 0, m[2]); if (!t) return false; q.time = t })
    take(/\sat\s+(\d{1,2})(?=\s)/i, (m) => { const h = Number(m[1]); const t = to24(h < 7 ? h + 12 : h, 0); if (!t) return false; q.time = t })
  }
  // duration: for 1h, 90m, 1.5 hours, 30 min
  take(/\s(?:for\s+)?(\d+(?:\.\d+)?)\s*(h|hr|hrs|hour|hours)(?:\s*(\d+)\s*(?:m|min|mins))?(?=\s)/i, (m) => { q.durationMin = Math.round(Number(m[1]) * 60 + Number(m[3] ?? 0)) })
  take(/\s(?:for\s+)?(\d+)\s*(m|min|mins|minutes)(?=\s)/i, (m) => { q.durationMin = Number(m[1]) })
  // dates
  take(/\s(today|tonight)(?=\s)/i, (m) => { q.date = ref; if (m[1].toLowerCase() === 'tonight' && !q.time) q.time = '20:00' })
  take(/\s(tomorrow|tmrw|tmr)(?=\s)/i, () => { q.date = addDays(ref, 1) })
  take(/\sin\s+(\d+)\s+(day|week)s?(?=\s)/i, (m) => { q.date = addDays(ref, Number(m[1]) * (m[2].toLowerCase() === 'week' ? 7 : 1)) })
  take(/\s(\d{4})-(\d{2})-(\d{2})(?=\s)/, (m) => { q.date = `${m[1]}-${m[2]}-${m[3]}` })
  take(/\s(\d{1,2})[/.](\d{1,2})(?:[/.](\d{2,4}))?(?=\s)/, (m) => {
    const d = Number(m[1]), mo = Number(m[2]); if (mo < 1 || mo > 12 || d < 1 || d > 31) return false
    let y = m[3] ? Number(m[3].length === 2 ? '20' + m[3] : m[3]) : Number(ref.slice(0, 4))
    let out = fmt(y, mo, d); if (!m[3] && out < ref) { y += 1; out = fmt(y, mo, d) }
    q.date = out
  })
  take(/\s(?:on\s+)?(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?=\s)|\s(?:on\s+)?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{1,2})(?:st|nd|rd|th)?(?=\s)/i, (m) => {
    const d = Number(m[1] ?? m[4]); const mo = monIndex((m[2] ?? m[3]).toLowerCase()) + 1
    let y = Number(ref.slice(0, 4)); let out = fmt(y, mo, d); if (out < ref) { y += 1; out = fmt(y, mo, d) }
    q.date = out
  })
  take(new RegExp(`\\s(?:on\\s+)?(next\\s+)?(${DAY_WORD})(?=\\s)`, 'i'), (m) => {
    const w = wdIndex(m[2].toLowerCase())
    const n = (w - dow(ref) + 7) % 7
    q.date = addDays(ref, m[1] && n === 0 ? 7 : n)
  })
  if (q.time && !q.date) q.date = ref
  if (q.recurrence && !q.date) q.date = ref
  q.title = s.replace(/\s+/g, ' ').replace(/\s(on|at)\s*$/i, '').trim()
  q.title = q.title.charAt(0).toUpperCase() + q.title.slice(1)
  return q
}

/** Move a task so the occurrence on `fromDate` lands on `toDate` (shifts the whole series), optionally at a new time. */
export function moveTask(t: Task, fromDate: string, toDate: string, startMin?: number): Task {
  const delta = diffDays(fromDate, toDate)
  const out: Task = { ...t }
  if (t.dueDate) out.dueDate = addDays(t.dueDate, delta)
  else out.dueDate = toDate
  if (startMin !== undefined) out.dueTime = `${pad(Math.floor(startMin / 60))}:${pad(startMin % 60)}`
  if (out.recurrence?.anchorDay) out.recurrence = { ...out.recurrence, anchorDay: Number(out.dueDate!.slice(8)) }
  return out
}

export const fmtMin = (n: number) => `${pad(Math.floor(n / 60) % 24)}:${pad(n % 60)}`
export function labelHour(h: number) {
  if (h === 0 || h === 24) return '12 AM'
  if (h === 12) return 'Noon'
  return h < 12 ? `${h} AM` : `${h - 12} PM`
}
export function labelTime(n: number) {
  const h = Math.floor(n / 60) % 24, m = n % 60
  const ap = h < 12 ? 'AM' : 'PM'
  const hh = h % 12 === 0 ? 12 : h % 12
  return m ? `${hh}:${pad(m)} ${ap}` : `${hh} ${ap}`
}
