// Date helpers. Dates are local calendar dates stored as 'YYYY-MM-DD' strings,
// so a due date never shifts with time zones or daylight-saving changes.

export type Unit = 'day' | 'week' | 'month' | 'year'

const pad = (n: number) => String(n).padStart(2, '0')

export function fmt(y: number, m: number, d: number): string {
  return `${y}-${pad(m)}-${pad(d)}`
}

export function parse(s: string): [number, number, number] {
  const [y, m, d] = s.split('-').map(Number)
  return [y, m, d]
}

export function today(now: Date = new Date()): string {
  return fmt(now.getFullYear(), now.getMonth() + 1, now.getDate())
}

const utc = (s: string) => {
  const [y, m, d] = parse(s)
  return Date.UTC(y, m - 1, d)
}

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate()
}

export function addDays(s: string, n: number): string {
  const t = new Date(utc(s) + n * 864e5)
  return fmt(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate())
}

/** Add months, clamping to the month's last day. anchorDay keeps "31st" stable across short months. */
export function addMonths(s: string, n: number, anchorDay?: number): string {
  const [y, m, d] = parse(s)
  const total = y * 12 + (m - 1) + n
  const ny = Math.floor(total / 12)
  const nm = (total % 12) + 1
  const day = Math.min(anchorDay ?? d, daysInMonth(ny, nm))
  return fmt(ny, nm, day)
}

export function addInterval(s: string, every: number, unit: Unit, anchorDay?: number): string {
  switch (unit) {
    case 'day':
      return addDays(s, every)
    case 'week':
      return addDays(s, every * 7)
    case 'month':
      return addMonths(s, every, anchorDay)
    case 'year':
      return addMonths(s, every * 12, anchorDay)
  }
}

/** Whole days from a to b (positive when b is later). */
export function diffDays(a: string, b: string): number {
  return Math.round((utc(b) - utc(a)) / 864e5)
}

export function minDate(...ds: (string | null | undefined)[]): string | null {
  const v = ds.filter(Boolean) as string[]
  return v.length ? v.sort()[0] : null
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export function nice(s: string | null | undefined, withYear = false): string {
  if (!s) return '—'
  const [y, m, d] = parse(s)
  return `${d} ${MONTHS[m - 1]}${withYear || y !== new Date().getFullYear() ? ' ' + y : ''}`
}

export function relative(s: string, ref: string = today()): string {
  const n = diffDays(ref, s)
  if (n === 0) return 'today'
  if (n === 1) return 'tomorrow'
  if (n === -1) return 'yesterday'
  if (n < 0) return `${-n} days ago`
  if (n < 14) return `in ${n} days`
  return nice(s)
}

export function monthKey(s: string): string {
  return s.slice(0, 7)
}

export function unitLabel(every: number, unit: Unit): string {
  return `${every} ${unit}${every === 1 ? '' : 's'}`
}
