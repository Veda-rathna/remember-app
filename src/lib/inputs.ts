// Parsing and formatting for the app's own time, duration, date and amount inputs.
// Everything here is pure so it can be tested without a browser.

const pad = (n: number) => String(n).padStart(2, '0')

/** "HH:mm" -> minutes after midnight. */
export const hmToMin = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + (m || 0) }
/** minutes after midnight -> "HH:mm" (wraps past midnight). */
export const minToHm = (n: number) => { n = ((Math.round(n) % 1440) + 1440) % 1440; return `${pad(Math.floor(n / 60))}:${pad(n % 60)}` }

/** "19:30" -> "7:30 PM", "07:00" -> "7:00 AM". */
export function formatTime(hhmm?: string) {
  if (!hhmm) return ''
  const n = hmToMin(hhmm)
  const h = Math.floor(n / 60), m = n % 60
  return `${((h + 11) % 12) + 1}:${pad(m)} ${h < 12 ? 'AM' : 'PM'}`
}

/**
 * Reads what people type for a time: "7", "7pm", "7:30", "730pm", "1930", "19.30",
 * "7 30 p", "noon", "midnight". A bare hour from 1 to 6 with no AM/PM is read as PM
 * (people rarely mean 3 at night), unless `ampm` says otherwise.
 */
export function parseTimeText(s: string): string | null {
  s = s.trim().toLowerCase().replace(/\./g, ':').replace(/\s+/g, ' ')
  if (!s) return null
  if (s === 'noon' || s === 'midday') return '12:00'
  if (s === 'midnight') return '00:00'
  const m = s.match(/^(\d{1,4})(?:[: ](\d{1,2}))?\s*(am|pm|a|p|a m|p m)?$/)
  if (!m) return null
  let hs = m[1], ms = m[2]
  if (!ms && hs.length >= 3) { ms = hs.slice(-2); hs = hs.slice(0, -2) }
  let h = Number(hs)
  const min = ms ? Number(ms) : 0
  if (ms && ms.length === 1) return null
  if (min > 59) return null
  const ap = m[3]?.replace(' ', '')
  if (ap) {
    if (h < 1 || h > 12) return null
    if (ap.startsWith('p') && h !== 12) h += 12
    if (ap.startsWith('a') && h === 12) h = 0
  } else {
    if (h === 24 && min === 0) h = 0
    if (h > 23) return null
    if (h >= 1 && h <= 6 && hs.length === 1) h += 12
  }
  return `${pad(h)}:${pad(min)}`
}

/** 90 -> "1 h 30 min", 45 -> "45 min", 120 -> "2 h". */
export function formatDuration(min?: number) {
  if (min === undefined || !Number.isFinite(min)) return ''
  const h = Math.floor(min / 60), m = Math.round(min % 60)
  if (!h) return `${m} min`
  return m ? `${h} h ${m} min` : `${h} h`
}

/** Short form for chips: 90 -> "1h 30m". */
export function shortDuration(min: number) {
  const h = Math.floor(min / 60), m = min % 60
  if (!h) return `${m}m`
  return m ? `${h}h ${m}m` : `${h}h`
}

/** "45", "45m", "1h", "1.5h", "1h30", "1h 30m", "1:30", "2 hours 15 mins", "half hour" -> minutes. */
export function parseDurationText(s: string): number | null {
  s = s.trim().toLowerCase()
  if (!s) return null
  if (/^half( an)? ?h(ou)?r$/.test(s)) return 30
  let m = s.match(/^(\d+(?:\.\d+)?)$/)
  if (m) return Math.round(Number(m[1]))
  m = s.match(/^(\d+):(\d{1,2})$/)
  if (m) return Number(m[1]) * 60 + Number(m[2])
  m = s.match(/^(?:(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours))?\s*(?:(\d+)\s*(?:m|min|mins|minute|minutes)?)?$/)
  if (m && (m[1] || m[2])) return Math.round((m[1] ? Number(m[1]) * 60 : 0) + (m[2] ? Number(m[2]) : 0))
  return null
}

// ---------- dates ----------

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']

export const isoOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const dateOf = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d) }
export const addDaysIso = (iso: string, n: number) => { const d = dateOf(iso); d.setDate(d.getDate() + n); return isoOf(d) }

/** "2026-12-16" -> "Wed, 16 Dec 2026" (the year is left out when it is `thisYear`). */
export function formatDate(iso?: string, thisYear?: number) {
  if (!iso) return ''
  const d = dateOf(iso)
  if (Number.isNaN(d.getTime())) return ''
  const day = DAYS[d.getDay()]
  const mon = MONTHS[d.getMonth()]
  const cap = (x: string) => x[0].toUpperCase() + x.slice(1)
  return `${cap(day)}, ${d.getDate()} ${cap(mon)}${d.getFullYear() === thisYear ? '' : ' ' + d.getFullYear()}`
}

function valid(y: number, m: number, d: number) {
  const x = new Date(y, m - 1, d)
  return x.getFullYear() === y && x.getMonth() === m - 1 && x.getDate() === d ? isoOf(x) : null
}

/**
 * Reads what people type for a date. Day comes before month, as in India:
 * "16/12", "16-12-2026", "16 dec", "dec 16", "2026-12-16", "today", "tomorrow",
 * "yesterday", "mon", "next friday", "in 3 days", "+2w".
 * A day and month with no year means the next time that date comes round,
 * unless `past` is set (for "done on" style fields), then the last time.
 */
export function parseDateText(s: string, ref: string, past = false): string | null {
  s = s.trim().toLowerCase().replace(/,/g, ' ').replace(/\s+/g, ' ')
  if (!s) return null
  if (s === 'today' || s === 'tod' || s === 'now') return ref
  if (s === 'tomorrow' || s === 'tmrw' || s === 'tom') return addDaysIso(ref, 1)
  if (s === 'yesterday') return addDaysIso(ref, -1)
  let m = s.match(/^(?:in )?\+?(\d+) ?(d|day|days|w|wk|week|weeks|m|mo|month|months)$/)
  if (m && (s.startsWith('in') || s.startsWith('+') || /[a-z]/.test(m[2]))) {
    const n = Number(m[1]), u = m[2][0]
    if (u === 'd') return addDaysIso(ref, n)
    if (u === 'w') return addDaysIso(ref, n * 7)
    const d = dateOf(ref); const day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + n)
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
    d.setDate(Math.min(day, last)); return isoOf(d)
  }
  m = s.match(/^(next |this )?([a-z]{3})[a-z]*$/)
  if (m && DAYS.includes(m[2])) {
    const want = DAYS.indexOf(m[2]), now = dateOf(ref).getDay()
    let diff = (want - now + 7) % 7
    if (diff === 0 && m[1] === 'next ') diff = 7
    if (past && diff > 0) diff -= 7
    return addDaysIso(ref, diff)
  }
  m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)
  if (m) return valid(+m[1], +m[2], +m[3])
  const ry = dateOf(ref).getFullYear()
  const fill = (d: number, mo: number, y?: number) => {
    if (y !== undefined) return valid(y < 100 ? 2000 + y : y, mo, d)
    const a = valid(ry, mo, d)
    if (!a) return valid(ry + (past ? -1 : 1), mo, d)
    if (!past && a < ref) return valid(ry + 1, mo, d)
    if (past && a > ref) return valid(ry - 1, mo, d)
    return a
  }
  m = s.match(/^(\d{1,2})[/\-. ](\d{1,2})(?:[/\-. ](\d{2}|\d{4}))?$/)
  if (m) return fill(+m[1], +m[2], m[3] ? +m[3] : undefined)
  m = s.match(/^(\d{1,2})(?:st|nd|rd|th)? ([a-z]{3})[a-z]*(?: (\d{2}|\d{4}))?$/)
  if (m && MONTHS.includes(m[2])) return fill(+m[1], MONTHS.indexOf(m[2]) + 1, m[3] ? +m[3] : undefined)
  m = s.match(/^([a-z]{3})[a-z]* (\d{1,2})(?:st|nd|rd|th)?(?: (\d{2}|\d{4}))?$/)
  if (m && MONTHS.includes(m[1])) return fill(+m[2], MONTHS.indexOf(m[1]) + 1, m[3] ? +m[3] : undefined)
  m = s.match(/^(\d{1,2})$/)
  if (m) {
    // just a day of the month: the next (or last) time that day comes round
    const d = dateOf(ref)
    for (let i = 0; i < 3; i++) {
      const mo = d.getMonth() + 1 + (past ? -i : i)
      const x = new Date(d.getFullYear(), mo - 1, +m[1])
      if (x.getDate() !== +m[1]) continue
      const iso = isoOf(x)
      if (past ? iso <= ref : iso >= ref) return iso
    }
    return null
  }
  return null
}

/** The 6 x 7 grid of days shown for a month, starting on Monday. */
export function monthGrid(year: number, month: number): string[] {
  const first = new Date(year, month, 1)
  const lead = (first.getDay() + 6) % 7
  const start = new Date(year, month, 1 - lead)
  return Array.from({ length: 42 }, (_, i) => isoOf(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)))
}

// ---------- amounts ----------

/**
 * Reads an amount: "45000", "45,000", "45k", "1.2 lakh", "1.5L", "2 cr", "₹ 1,200.50".
 * Returns undefined for an empty box and null for text it cannot read.
 */
export function parseAmountText(s: string): number | null | undefined {
  s = s.trim().toLowerCase().replace(/[₹$€£,\s]|\brs\.?|\binr\b/g, '')
  if (!s) return undefined
  const m = s.match(/^(-?\d*\.?\d+)(k|thousand|l|lac|lakh|lakhs|cr|crore|crores|m|mn)?$/)
  if (!m) return null
  const mult: Record<string, number> = { k: 1e3, thousand: 1e3, l: 1e5, lac: 1e5, lakh: 1e5, lakhs: 1e5, cr: 1e7, crore: 1e7, crores: 1e7, m: 1e6, mn: 1e6 }
  const v = Number(m[1]) * (m[2] ? mult[m[2]] : 1)
  return Math.round(v * 100) / 100
}

/** 4500000 -> "45,00,000" for INR (Indian grouping), "4,500,000" for others. */
export function groupAmount(n: number | undefined, currency = 'INR') {
  if (n === undefined || !Number.isFinite(n)) return ''
  return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', { maximumFractionDigits: 2 }).format(n)
}

/** The symbol for a currency code, e.g. INR -> "₹". */
export function currencySymbol(code = 'INR') {
  try {
    const p = new Intl.NumberFormat('en-IN', { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol' }).formatToParts(0)
    return p.find((x) => x.type === 'currency')?.value ?? code
  } catch { return code }
}
