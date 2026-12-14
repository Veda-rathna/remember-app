// Income, budgets and period maths.
import { addDays, addInterval, addMonths, diffDays, fmt, parse, today } from './dates.js'
import { expenses, uid } from './engine.js'
import type { Budget, BudgetPeriod, IncomeSource, State } from './types.js'

export type Range = { from: string; to: string }

/** The period window that contains `ref`. Weeks run Monday to Sunday. */
export function periodRange(period: BudgetPeriod, ref = today(), start?: string, end?: string): Range {
  const [y, m] = parse(ref)
  switch (period) {
    case 'week': {
      const [yy, mm, dd] = parse(ref)
      const dow = (new Date(Date.UTC(yy, mm - 1, dd)).getUTCDay() + 6) % 7
      const from = addDays(ref, -dow)
      return { from, to: addDays(from, 6) }
    }
    case 'month': {
      const from = fmt(y, m, 1)
      return { from, to: addDays(addMonths(from, 1), -1) }
    }
    case 'quarter': {
      const qm = Math.floor((m - 1) / 3) * 3 + 1
      const from = fmt(y, qm, 1)
      return { from, to: addDays(addMonths(from, 3), -1) }
    }
    case 'year':
      return { from: fmt(y, 1, 1), to: fmt(y, 12, 31) }
    case 'custom':
      return { from: start ?? ref, to: end ?? start ?? ref }
  }
}

export function shiftRange(period: BudgetPeriod, r: Range, n: number): Range {
  if (period === 'week') return { from: addDays(r.from, 7 * n), to: addDays(r.to, 7 * n) }
  if (period === 'custom') {
    const len = diffDays(r.from, r.to) + 1
    return { from: addDays(r.from, len * n), to: addDays(r.to, len * n) }
  }
  const months = period === 'month' ? 1 : period === 'quarter' ? 3 : 12
  const from = addMonths(r.from, months * n)
  return { from, to: addDays(addMonths(from, months), -1) }
}

export const inRange = (d: string, r: Range) => d >= r.from && d <= r.to

export function spentIn(st: State, r: Range, categoryId?: string) {
  return expenses(st).filter((e) => inRange(e.date, r) && (!categoryId || e.categoryId === categoryId))
}

export function incomeIn(st: State, r: Range) {
  return st.incomes.flatMap((i) => i.receipts.filter((p) => inRange(p.date, r)).map((p) => ({ ...p, name: i.name, type: i.type })))
    .sort((a, b) => (a.date < b.date ? 1 : -1))
}

export interface BudgetInfo {
  range: Range
  spent: number
  left: number
  pct: number
  daysTotal: number
  daysLeft: number
  /** how much can be spent per day for the rest of the period */
  perDay: number
  /** spend at the end of the period if the current pace continues */
  projected: number
  state: 'ok' | 'warn' | 'over'
}

export function budgetInfo(st: State, b: Budget, ref = today()): BudgetInfo {
  const range = periodRange(b.period, ref, b.start, b.end)
  const spent = spentIn(st, range, b.categoryId).reduce((s, e) => s + e.amount, 0)
  const daysTotal = diffDays(range.from, range.to) + 1
  const elapsed = Math.min(daysTotal, Math.max(1, diffDays(range.from, ref) + 1))
  const daysLeft = Math.max(0, diffDays(ref, range.to) + 1)
  const left = b.amount - spent
  const pct = b.amount > 0 ? spent / b.amount : 0
  const projected = ref < range.from ? 0 : (spent / elapsed) * daysTotal
  return {
    range, spent, left, pct, daysTotal, daysLeft,
    perDay: daysLeft ? Math.max(0, left) / daysLeft : 0,
    projected,
    state: pct >= 1 ? 'over' : pct >= 0.8 || projected > b.amount * 1.05 ? 'warn' : 'ok',
  }
}

/** Mark a repeating income (salary) as received and move to the next pay date. */
export function receiveIncome(i: IncomeSource, on = today(), amount = i.amount): IncomeSource {
  const receipts = [{ id: uid(), date: on, amount }, ...i.receipts]
  if (!i.every || !i.unit || !i.nextDate) return { ...i, receipts }
  let next = addInterval(i.nextDate, i.every, i.unit, i.anchorDay)
  while (next <= on) next = addInterval(next, i.every, i.unit, i.anchorDay)
  return { ...i, receipts, nextDate: next, snoozedUntil: undefined }
}

export function monthlyIncome(i: IncomeSource) {
  if (!i.active || !i.every || !i.unit) return 0
  const perDay = { day: 1, week: 7, month: 30.4375, year: 365.25 }[i.unit] * i.every
  return (i.amount / perDay) * 30.4375
}

/** Expected income dates inside a range (for planning). */
export function expectedIncome(st: State, r: Range) {
  const rows: { date: string; name: string; amount: number }[] = []
  for (const i of st.incomes) {
    if (!i.active || !i.every || !i.unit || !i.nextDate) continue
    let d = i.nextDate
    let guard = 0
    while (d <= r.to && guard++ < 400) {
      if (d >= r.from) rows.push({ date: d, name: i.name, amount: i.amount })
      d = addInterval(d, i.every, i.unit, i.anchorDay)
    }
  }
  return rows.sort((a, b) => (a.date < b.date ? -1 : 1))
}

export function monthsBack(n: number, ref = today()): Range[] {
  const first = ref.slice(0, 8) + '01'
  return Array.from({ length: n }, (_, k) => {
    const from = addMonths(first, k - n + 1)
    return { from, to: addDays(addMonths(from, 1), -1) }
  })
}
