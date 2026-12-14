// Reading CSV / Excel schedules into editable rows, and turning rows into plan tasks.
import { addDays, fmt, today } from './dates.js'
import { shiftStamp, taskStatus, uid } from './engine.js'
import { DEFAULT_DURATION, planRecurrence, stepRecurrence as stepRecurrenceSafe, weekday } from './schedule.js'
import type { Category, Plan, RepeatKind, Task } from './types.js'

export interface EditRow {
  id: string
  title: string
  day: string
  date: string
  time: string
  duration: string
  deadline: string
  repeat: string
  category: string
  notes: string
  skip: boolean
}
export type Col = Exclude<keyof EditRow, 'id' | 'skip'>
export const COLS: { key: Col; label: string; width?: string; hint?: string }[] = [
  { key: 'title', label: 'Title', width: '280px' },
  { key: 'day', label: 'Day', width: '80px', hint: '1, 2, 3… or Mon, Sat' },
  { key: 'date', label: 'Date', width: '140px', hint: 'Overrides Day' },
  { key: 'time', label: 'Time', width: '100px' },
  { key: 'duration', label: 'Mins', width: '80px' },
  { key: 'deadline', label: 'Deadline', width: '150px', hint: '18:00, +1 18:00 or a date' },
  { key: 'repeat', label: 'Repeat', width: '110px' },
  { key: 'category', label: 'Category', width: '130px' },
  { key: 'notes', label: 'Notes', width: '240px' },
]

export const blankRow = (p: Partial<EditRow> = {}): EditRow => ({
  id: uid(), title: '', day: '', date: '', time: '', duration: '', deadline: '', repeat: '', category: '', notes: '', skip: false, ...p,
})

/* ---------- CSV ---------- */

export function parseCSV(text: string): string[][] {
  text = text.replace(/^﻿/, '')
  const firstLine = text.split(/\r?\n/, 1)[0] ?? ''
  const delim = [',', ';', '\t'].map((d) => [d, firstLine.split(d).length] as const).sort((a, b) => b[1] - a[1])[0][0]
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let q = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (q) {
      if (ch === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++ } else q = false
      } else cell += ch
    } else if (ch === '"' && cell === '') q = true
    else if (ch === delim) { row.push(cell); cell = '' }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      row.push(cell); rows.push(row); row = []; cell = ''
    } else cell += ch
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row) }
  return rows.filter((r) => r.some((c) => c.trim() !== ''))
}

const csvCell = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)
export const toCSV = (rows: string[][]) => rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n'

/* ---------- Header matching ---------- */

const ALIASES: Record<Col, string[]> = {
  title: ['title', 'task', 'topic', 'topics', 'name', 'subject', 'activity', 'item', 'what', 'todo', 'event', 'work', 'goal'],
  day: ['day', 'dayno', 'daynumber', 'dayno.', 'dayofplan', 'dayindex', 'weekday', 'dayofweek'],
  date: ['date', 'on', 'scheduleddate', 'startdate', 'when'],
  time: ['time', 'start', 'starttime', 'at', 'from', 'slot'],
  duration: ['duration', 'durationmin', 'durationmins', 'durationminutes', 'minutes', 'mins', 'min', 'length', 'hours', 'durationhours', 'timeneeded'],
  deadline: ['deadline', 'due', 'dueby', 'duedate', 'duetime', 'endby', 'finishby', 'by'],
  repeat: ['repeat', 'repeats', 'recurrence', 'recurring', 'frequency', 'every'],
  category: ['category', 'type', 'tag', 'tags', 'area', 'group', 'section'],
  notes: ['notes', 'note', 'description', 'details', 'resources', 'link', 'links', 'comment', 'comments', 'remarks', 'subtopics'],
}
const norm = (h: string) => h.toLowerCase().replace(/\(.*?\)/g, (m) => m.replace(/[()]/g, '')).replace(/[^a-z0-9]/g, '')

export function mapHeaders(headers: string[]): (Col | null)[] {
  const used = new Set<Col>()
  return headers.map((h) => {
    const n = norm(h)
    if (!n) return null
    let hit = (Object.keys(ALIASES) as Col[]).find((c) => !used.has(c) && ALIASES[c].includes(n))
    if (!hit) hit = (Object.keys(ALIASES) as Col[]).find((c) => !used.has(c) && ALIASES[c].some((a) => a.length > 3 && n.startsWith(a)))
    if (hit) used.add(hit)
    return hit ?? null
  })
}

/** A table (first row = headers) to editable rows. Columns we don't know are added to notes. */
export function tableToRows(table: string[][]): { rows: EditRow[]; mapped: (Col | null)[]; headers: string[] } {
  if (!table.length) return { rows: [], mapped: [], headers: [] }
  const headers = table[0].map((h) => String(h ?? '').trim())
  let mapped = mapHeaders(headers)
  let body = table.slice(1)
  // No recognisable header: treat the first column as the title.
  if (!mapped.includes('title')) {
    if (mapped.every((m) => m === null)) { body = table; mapped = headers.map((_, i) => (i === 0 ? 'title' : null)) }
    else { const i = mapped.indexOf(null); if (i >= 0) mapped[i] = 'title' }
  }
  const hoursCol = headers.findIndex((h, i) => mapped[i] === 'duration' && /hour|hrs/i.test(h))
  const rows = body.map((r) => {
    const row = blankRow()
    const extra: string[] = []
    r.forEach((v, i) => {
      const val = String(v ?? '').trim()
      if (!val) return
      const c = mapped[i]
      if (c) row[c] = c === 'duration' && i === hoursCol && !Number.isNaN(Number(val)) ? String(Math.round(Number(val) * 60)) : val
      else if (headers[i]) extra.push(`${headers[i]}: ${val}`)
    })
    if (extra.length) row.notes = [row.notes, ...extra].filter(Boolean).join(' · ')
    return row
  }).filter((r) => r.title || r.day || r.date)
  return { rows, mapped, headers }
}

/* ---------- Excel ---------- */

const excelDate = (d: Date) => fmt(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate())
const excelTime = (d: Date) => `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`

/** Excel cells to strings: dates become YYYY-MM-DD, times HH:mm. */
export function sheetToTable(data: unknown[][]): string[][] {
  if (!data.length) return []
  const headers = (data[0] ?? []).map((h) => String(h ?? ''))
  const mapped = mapHeaders(headers)
  return data.map((r, ri) => (r ?? []).map((v, i) => {
    if (ri === 0) return String(v ?? '')
    const c = mapped[i]
    if (v instanceof Date) {
      const hasTime = v.getUTCHours() || v.getUTCMinutes()
      if (c === 'time') return excelTime(v)
      if (v.getUTCFullYear() < 1901) return excelTime(v) // a time-only cell
      return hasTime && (c === 'deadline' || c === 'date') ? `${excelDate(v)} ${excelTime(v)}` : excelDate(v)
    }
    if (typeof v === 'number' && (c === 'time') && v > 0 && v < 1) {
      const m = Math.round(v * 24 * 60)
      return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
    }
    return v === null || v === undefined ? '' : String(v)
  }))
}

export async function readFileToRows(file: File): Promise<ReturnType<typeof tableToRows>> {
  const name = file.name.toLowerCase()
  if (name.endsWith('.xlsx') || name.endsWith('.xlsm')) {
    const { readSheet } = await import('read-excel-file/universal')
    const data = (await readSheet(file)) as unknown[][]
    return tableToRows(sheetToTable(data))
  }
  if (name.endsWith('.xls')) throw new Error('Old .xls files are not supported. Save it as .xlsx or .csv and try again.')
  return tableToRows(parseCSV(await file.text()))
}

/* ---------- Parsing cell values ---------- */

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']

const valid = (y: number, m: number, d: number) => {
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 1900 || y > 2200) return null
  const dt = new Date(Date.UTC(y, m - 1, d))
  return dt.getUTCDate() === d ? fmt(y, m, d) : null
}

/** YYYY-MM-DD, DD-MM-YYYY, DD/MM/YYYY (Indian order), "15 Dec 2026", "Dec 15". */
export function parseDate(s: string, ref = today()): string | null {
  s = s.trim().toLowerCase()
  if (!s) return null
  if (s === 'today') return ref
  if (s === 'tomorrow') return addDays(ref, 1)
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/)
  if (m) return valid(+m[1], +m[2], +m[3])
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/)
  if (m) return valid(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1])
  m = s.match(/^(\d{1,2})(?:st|nd|rd|th)?[\s-]+([a-z]{3})[a-z]*,?[\s-]*(\d{4})?$/)
  if (m && MONTHS.includes(m[2])) return valid(m[3] ? +m[3] : +ref.slice(0, 4), MONTHS.indexOf(m[2]) + 1, +m[1])
  m = s.match(/^([a-z]{3})[a-z]*[\s-]+(\d{1,2})(?:st|nd|rd|th)?,?[\s-]*(\d{4})?$/)
  if (m && MONTHS.includes(m[1])) return valid(m[3] ? +m[3] : +ref.slice(0, 4), MONTHS.indexOf(m[1]) + 1, +m[2])
  return null
}

/** "7", "7:30", "07:30", "7 am", "7:30 PM", "19.30" → "HH:mm". */
export function parseTime(s: string): string | null {
  s = s.trim().toLowerCase().replace(/\s+/g, '')
  if (!s) return null
  const m = s.match(/^(\d{1,2})(?:[:.](\d{2}))?(am|pm|a|p)?$/)
  if (!m) return null
  let h = +m[1]
  const min = m[2] ? +m[2] : 0
  if (m[3]) {
    if (h < 1 || h > 12) return null
    if (m[3].startsWith('p') && h !== 12) h += 12
    if (m[3].startsWith('a') && h === 12) h = 0
  } else if (!m[2] && h > 24) return null
  if (h > 23 || min > 59) return null
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`
}

/** "90", "90 min", "1.5h", "1h 30m", "2 hours" → minutes. */
export function parseDuration(s: string): number | null {
  s = s.trim().toLowerCase()
  if (!s) return null
  if (/^\d+(\.\d+)?$/.test(s)) return Math.round(Number(s))
  const h = s.match(/(\d+(?:\.\d+)?)\s*(h|hr|hrs|hour|hours)\b/)
  const mm = s.match(/(\d+)\s*(m|min|mins|minute|minutes)\b/)
  if (!h && !mm) return null
  return Math.round((h ? Number(h[1]) * 60 : 0) + (mm ? Number(mm[1]) : 0))
}

export function parseRepeat(s: string): RepeatKind | null {
  const n = s.trim().toLowerCase().replace(/[^a-z]/g, '')
  if (!n || ['none', 'no', 'once', 'never', 'onetime', 'false', 'off'].includes(n)) return 'none'
  if (['daily', 'everyday', 'eachday', 'day', 'yes', 'true', 'on'].includes(n)) return 'daily'
  if (['weekly', 'everyweek', 'week', 'eachweek'].includes(n)) return 'weekly'
  if (['weekdays', 'weekday', 'monfri', 'mondaytofriday', 'workdays'].includes(n)) return 'weekdays'
  if (['weekends', 'weekend', 'satsun', 'saturdaysunday'].includes(n)) return 'weekends'
  return null
}

/** Day column: "1", "Day 3", "Mon", "Saturday", "weekend". Returns a date from the start. */
export function dayToDate(s: string, start: string): string | null {
  const n = s.trim().toLowerCase()
  if (!n) return null
  const num = n.match(/^(?:day\s*)?(\d{1,4})$/)
  if (num) return +num[1] >= 1 ? addDays(start, +num[1] - 1) : null
  const key = n === 'weekend' ? 'sat' : n.slice(0, 3)
  const wd = DAYS.indexOf(key)
  if (wd < 0) return null
  let d = start
  while (weekday(d) !== wd) d = addDays(d, 1)
  return d
}

/* ---------- Resolving rows ---------- */

export type DeadlineMode = 'off' | 'column' | 'default'
export interface ImportOptions {
  startDate: string
  /** used when a row has no time; '' = leave untimed */
  defaultTime: string
  defaultDuration: number
  /** off: no deadlines; column: only rows that give one; default: rows without one get the default */
  deadlineMode: DeadlineMode
  /** default deadline: N days after the task's day, at this time */
  deadlineDays: number
  deadlineTime: string
}

export const defaultOptions = (ref = today()): ImportOptions => ({
  startDate: ref, defaultTime: '', defaultDuration: DEFAULT_DURATION, deadlineMode: 'column', deadlineDays: 0, deadlineTime: '23:59',
})

export interface Resolved {
  id: string
  ok: boolean
  errors: Partial<Record<Col, string>>
  title: string
  date?: string
  time?: string
  durationMin?: number
  deadline?: string
  repeat: RepeatKind
  category: string
  notes?: string
}

export function parseDeadline(s: string, taskDate: string, start: string): string | null {
  const v = s.trim()
  if (!v) return null
  const t = parseTime(v)
  if (t) return `${taskDate}T${t}`
  let m = v.match(/^\+\s*(\d{1,3})\s*d?(?:ays?)?\s*(.*)$/i)
  if (m) {
    const d = addDays(taskDate, +m[1])
    if (!m[2]) return d
    const tt = parseTime(m[2])
    return tt ? `${d}T${tt}` : null
  }
  m = v.match(/^day\s*(\d{1,4})\s*(.*)$/i)
  if (m) {
    const d = addDays(start, +m[1] - 1)
    if (!m[2]) return d
    const tt = parseTime(m[2])
    return tt ? `${d}T${tt}` : null
  }
  m = v.match(/^(.+?)(?:[ T]+(\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm)?))?$/i)
  if (m) {
    const d = parseDate(m[1])
    if (!d) return null
    if (!m[2]) return d
    const tt = parseTime(m[2])
    return tt ? `${d}T${tt}` : null
  }
  return null
}

export function resolveRow(r: EditRow, o: ImportOptions): Resolved {
  const errors: Resolved['errors'] = {}
  const title = r.title.trim()
  if (!title) errors.title = 'Title is needed'
  let date: string | undefined
  if (r.date.trim()) {
    date = parseDate(r.date, o.startDate) ?? undefined
    if (!date) errors.date = 'Use a date like 2026-12-20 or 20/12/2026'
  } else if (r.day.trim()) {
    date = dayToDate(r.day, o.startDate) ?? undefined
    if (!date) errors.day = 'Use a number (1, 2, 3) or a weekday (Mon)'
  } else errors.day = 'Give a day number or a date'
  let time: string | undefined
  if (r.time.trim()) {
    time = parseTime(r.time) ?? undefined
    if (!time) errors.time = 'Use a time like 07:30 or 7:30 PM'
  } else if (o.defaultTime) time = o.defaultTime
  let durationMin: number | undefined
  if (r.duration.trim()) {
    const d = parseDuration(r.duration)
    if (d === null || d <= 0 || d > 24 * 60) errors.duration = 'Minutes, e.g. 90 or 1h 30m'
    else durationMin = d
  } else if (time) durationMin = o.defaultDuration
  const repeat = parseRepeat(r.repeat)
  if (repeat === null) errors.repeat = 'none, daily, weekly, weekdays or weekends'
  let deadline: string | undefined
  if (o.deadlineMode !== 'off' && date) {
    if (r.deadline.trim()) {
      deadline = parseDeadline(r.deadline, date, o.startDate) ?? undefined
      if (!deadline) errors.deadline = 'Use 18:00, +1 18:00, or 2026-12-20 18:00'
      else if (deadline.slice(0, 10) < date) errors.deadline = 'Deadline is before the task day'
    } else if (o.deadlineMode === 'default') {
      deadline = `${addDays(date, o.deadlineDays)}${o.deadlineTime ? 'T' + o.deadlineTime : ''}`
    }
  }
  return {
    id: r.id, ok: Object.keys(errors).length === 0, errors, title, date, time, durationMin, deadline,
    repeat: repeat ?? 'none', category: r.category.trim(), notes: r.notes.trim() || undefined,
  }
}

/* ---------- Bulk edits ---------- */

export function shiftRows(rows: EditRow[], ids: Set<string>, days: number, hours: number, o: ImportOptions): EditRow[] {
  return rows.map((r) => {
    if (!ids.has(r.id)) return r
    const x = { ...r }
    if (days) {
      if (x.date.trim()) { const d = parseDate(x.date, o.startDate); if (d) x.date = addDays(d, days) }
      else if (/^\d+$/.test(x.day.trim())) x.day = String(Math.max(1, +x.day + days))
      else { const d = x.day.trim() && dayToDate(x.day, o.startDate); if (d) { x.date = addDays(d, days); x.day = '' } }
      if (x.deadline.trim()) {
        const m = x.deadline.trim().match(/^(\d{4}-\d{2}-\d{2})(.*)$/)
        if (m) x.deadline = addDays(m[1], days) + m[2]
      }
    }
    if (hours) {
      const t = parseTime(x.time) ?? (o.defaultTime || null)
      if (t) {
        const [h, m] = t.split(':').map(Number)
        const n = Math.max(0, Math.min(23 * 60 + 59, h * 60 + m + Math.round(hours * 60)))
        x.time = `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`
      }
    }
    return x
  })
}

export function findReplace(rows: EditRow[], col: Col | 'all', find: string, repl: string, ids?: Set<string>): { rows: EditRow[]; count: number } {
  if (!find) return { rows, count: 0 }
  const re = new RegExp(find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi')
  let count = 0
  const cols = col === 'all' ? COLS.map((c) => c.key) : [col]
  const out = rows.map((r) => {
    if (ids && ids.size && !ids.has(r.id)) return r
    const x = { ...r }
    for (const c of cols) {
      const m = x[c].match(re)
      if (m) { count += m.length; x[c] = x[c].replace(re, repl) }
    }
    return x
  })
  return { rows: out, count }
}

/* ---------- Building the plan ---------- */

const PALETTE = ['#5b5bf0', '#16a34a', '#e5484d', '#c27a00', '#0ea5e9', '#d946ef', '#14b8a6', '#f97316']

export function matchCategory(name: string, cats: Category[]): Category | undefined {
  const n = name.trim().toLowerCase()
  if (!n) return undefined
  return cats.find((c) => c.id === n || c.name.toLowerCase() === n) ?? cats.find((c) => c.name.toLowerCase().startsWith(n))
}

export function planCycleDays(dates: string[]): number {
  if (!dates.length) return 7
  const s = [...dates].sort()
  const span = Math.round((Date.parse(s.at(-1)!) - Date.parse(s[0])) / 864e5) + 1
  return Math.max(7, Math.ceil(span / 7) * 7)
}

export function buildPlan(name: string, rows: Resolved[], o: ImportOptions, cats: Category[], opts: { loop: boolean; repeatsOn: boolean; cycleDays?: number }, ref = today()) {
  const good = rows.filter((r) => r.ok && r.date)
  const plan: Plan = {
    id: uid(), name: name.trim() || 'My plan', startDate: o.startDate, loop: opts.loop, repeatsOn: opts.repeatsOn,
    cycleDays: opts.cycleDays ?? planCycleDays(good.map((r) => r.date!)), paused: false, createdAt: ref,
  }
  const newCats: Category[] = []
  const all = [...cats]
  const catId = (n: string) => {
    if (!n) return undefined
    const hit = matchCategory(n, all)
    if (hit) return hit.id
    const c: Category = { id: uid(), name: n, color: PALETTE[(all.length + newCats.length) % PALETTE.length] }
    newCats.push(c)
    all.push(c)
    return c.id
  }
  const tasks: Task[] = good.map((r, i) => {
    const t: Task = {
      id: uid(), title: r.title, notes: r.notes, categoryId: catId(r.category), priority: 'medium', status: 'active',
      dueDate: r.date, dueTime: r.time, durationMin: r.durationMin, deadline: r.deadline, reminders: [0], history: [], createdAt: ref,
      planId: plan.id, planRepeat: r.repeat, planOrder: i,
    }
    t.recurrence = planRecurrence(plan, t)
    return t
  })
  return { plan, tasks, newCats }
}

export function exportPlanCSV(plan: Plan, tasks: Task[], cats: Category[]): string {
  const rows = tasks.filter((t) => t.planId === plan.id).sort((a, b) => (a.planOrder ?? 0) - (b.planOrder ?? 0))
  const name = (id?: string) => cats.find((c) => c.id === id)?.name ?? ''
  return toCSV([
    ['title', 'date', 'time', 'duration_min', 'deadline', 'repeat', 'category', 'notes', 'status'],
    ...rows.map((t) => [t.title, t.dueDate ?? '', t.dueTime ?? '', t.durationMin ? String(t.durationMin) : '', (t.deadline ?? '').replace('T', ' '),
      t.planRepeat ?? 'none', name(t.categoryId), t.notes ?? '', t.status]),
  ])
}

export const TEMPLATE_CSV = toCSV([
  ['title', 'day', 'time', 'duration_min', 'deadline', 'repeat', 'category', 'notes'],
  ['Arrays: two pointers and sliding window', '1', '07:00', '90', '23:00', 'none', 'DSA', 'Solve 5 easy + 2 medium'],
  ['Strings: hashing and anagrams', '2', '07:00', '90', '23:00', 'none', 'DSA', ''],
  ['Dynamic programming basics', '3', '07:00', '120', '+1 12:00', 'none', 'DSA', 'Fibonacci, climbing stairs, knapsack'],
  ['Revise and revisit the week', 'Sat', '10:00', '120', '', 'weekly', 'Revision', 'Redo the problems you got wrong'],
  ['Mock interview', 'Sun', '18:00', '60', '', 'weekly', 'Interview', ''],
])

export const AI_PROMPT = `Make me a study / work schedule as a CSV file I can import into my planner app.

Goal: <describe your goal, e.g. "placement prep for DSA in 4 weeks, 2 hours a day before college">

Use exactly these columns, in this order, with this header row:
title,day,time,duration_min,deadline,repeat,category,notes

Rules for each column:
- title: what to do (required), short and clear.
- day: 1 for the first day, 2 for the next day, and so on. You may use a weekday name (Mon, Sat) instead.
- time: start time in 24-hour HH:MM, e.g. 07:00. Leave empty if any time is fine.
- duration_min: how many minutes it takes, e.g. 90.
- deadline: optional. HH:MM means the same day (e.g. 23:00), "+1 12:00" means the next day at 12:00. Leave empty for no deadline.
- repeat: one of none, daily, weekly, weekdays, weekends.
- category: a short group name, e.g. DSA, Revision, Aptitude.
- notes: resources, links or sub-topics. Wrap the value in double quotes if it contains a comma.

Do not put two items at overlapping times on the same day, and leave short breaks between long sessions.
Reply with only the CSV inside one code block, no other text.`

/* ---------- Plan actions ---------- */

/** Re-apply the plan's loop / repeat switches to its tasks. Finished items come back when a repeat applies. */
export function applyPlanSwitches(plan: Plan, tasks: Task[], ref = today()): Task[] {
  return tasks.map((t) => {
    if (t.planId !== plan.id || t.status === 'archived') return t
    const recurrence = planRecurrence(plan, t)
    const x: Task = { ...t, recurrence }
    if (recurrence && x.status === 'done' && x.dueDate) {
      let d = x.dueDate
      let guard = 0
      while (d < ref && guard++ < 1000) d = stepRecurrenceSafe(d, recurrence)
      if (d === x.dueDate) d = stepRecurrenceSafe(d, recurrence)
      x.deadline = x.deadline ? shiftStamp(x.deadline, Math.round((Date.parse(d) - Date.parse(x.dueDate)) / 864e5)) : undefined
      x.dueDate = d
      x.status = 'active'
    }
    return x
  })
}

export function shiftPlan(planId: string, tasks: Task[], days: number): Task[] {
  return tasks.map((t) => t.planId === planId && t.status === 'active' && t.dueDate
    ? { ...t, dueDate: addDays(t.dueDate, days), deadline: t.deadline ? shiftStamp(t.deadline, days) : undefined }
    : t)
}

export function planProgress(planId: string, tasks: Task[], ref = today()) {
  const mine = tasks.filter((t) => t.planId === planId && t.status !== 'archived')
  const done = mine.filter((t) => t.status === 'done' || t.history.some((h) => !h.skipped)).length
  const overdue = mine.filter((t) => t.status === 'active' && taskStatus(t, ref) === 'overdue').length
  return { done, total: mine.length, overdue }
}
