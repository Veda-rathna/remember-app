import { nice } from '../lib/dates'

const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const p = (s: string) => s.split('-').map(Number) as [number, number, number]

/** Compact period label: "December 2026", "14-20 Dec", "2026", "1 Dec - 31 Dec" (year only when it differs from this year). */
export function rangeLabel(from: string, to: string, mode: string): string {
  const [fy, fm, fd] = p(from)
  const [ty, tm, td] = p(to)
  const thisYear = new Date().getFullYear()
  if (mode === 'year') return String(fy)
  if (mode === 'month' || (fd === 1 && fy === ty && fm === tm && td >= 28)) return `${MONTHS_LONG[fm - 1]} ${fy}`
  if (mode === 'week' && fy === ty && fm === tm) return `${fd}\u2013${td} ${MON[fm - 1]}${fy !== thisYear ? ' ' + fy : ''}`
  if (fy === ty && fy === thisYear) return `${nice(from)} \u2013 ${nice(to)}`
  return `${nice(from, true)} \u2013 ${nice(to, true)}`
}
