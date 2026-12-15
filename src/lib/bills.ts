// Bills and subscriptions with autopay, the monthly spending report, and savings goals.
import { addDays, addMonths, diffDays, today, unitLabel } from './dates.js'
import { completeTask, expenses, monthlyEquivalent, renewSub, subDue, type Expense } from './engine.js'
import { incomeIn, spentIn } from './finance.js'
import type { SavingsGoal, State } from './types.js'

export interface Bill {
  kind: 'sub' | 'task'
  id: string
  name: string
  amount: number
  cycle: string
  next: string | null
  autopay: boolean
  categoryId?: string
  monthly: number
}

const DAYS = { day: 1, week: 7, month: 30.4375, year: 365.25 }

export function bills(st: State): Bill[] {
  const out: Bill[] = []
  for (const s of st.subscriptions) {
    if (s.status === 'cancelled') continue
    out.push({ kind: 'sub', id: s.id, name: s.name, amount: s.amount, cycle: `every ${unitLabel(s.cycleEvery, s.cycleUnit)}`, next: subDue(s),
      autopay: !!s.autopay, categoryId: s.categoryId, monthly: s.status === 'paused' ? 0 : monthlyEquivalent(s) })
  }
  for (const t of st.tasks) {
    if (t.status !== 'active' || !t.amount) continue
    const r = t.recurrence
    out.push({ kind: 'task', id: t.id, name: t.title, amount: t.amount, cycle: r ? `every ${unitLabel(r.every, r.unit)}` : 'one time', next: t.dueDate ?? null,
      autopay: !!t.autopay, categoryId: t.categoryId, monthly: r ? (t.amount / (DAYS[r.unit] * r.every)) * 30.4375 : 0 })
  }
  return out.sort((a, b) => (a.next ?? '9999').localeCompare(b.next ?? '9999'))
}

/** Records autopay bills and renewals whose date has come. Mutates the draft; returns what was paid. */
export function processAutopay(d: State, ref = today()): { name: string; amount: number; date: string }[] {
  const paid: { name: string; amount: number; date: string }[] = []
  d.subscriptions = d.subscriptions.map((s) => {
    let x = s
    for (let g = 0; g < 60 && x.autopay && x.status === 'active' && x.nextRenewal <= ref; g++) {
      paid.push({ name: x.name, amount: x.amount, date: x.nextRenewal })
      x = renewSub(x, x.nextRenewal)
    }
    return x
  })
  d.tasks = d.tasks.map((t) => {
    let x = t
    for (let g = 0; g < 60 && x.autopay && x.amount && x.status === 'active' && x.dueDate && x.dueDate <= ref; g++) {
      paid.push({ name: x.title, amount: x.amount, date: x.dueDate })
      x = completeTask(x, x.dueDate, { cost: x.amount, notes: 'Autopay' })
    }
    return x
  })
  return paid
}

export interface MonthReport {
  month: string
  from: string
  to: string
  income: number
  spent: number
  saved: number
  rate: number
  prevSpent: number
  avg3: number
  byCat: { id: string; name: string; color: string; amount: number; prev: number }[]
  bySource: Record<Expense['source'], number>
  top: Expense[]
  daily: number[]
}

export function monthReport(st: State, month: string): MonthReport {
  const from = `${month}-01`
  const to = addDays(addMonths(from, 1), -1)
  const sum = (xs: { amount: number }[]) => xs.reduce((n, e) => n + e.amount, 0)
  const cur = spentIn(st, { from, to })
  const prevFrom = addMonths(from, -1)
  const prev = spentIn(st, { from: prevFrom, to: addDays(from, -1) })
  const income = sum(incomeIn(st, { from, to }))
  const spent = sum(cur)
  const past3 = [1, 2, 3].map((k) => { const f = addMonths(from, -k); return sum(spentIn(st, { from: f, to: addDays(addMonths(f, 1), -1) })) })
  const cats = new Map(st.categories.map((c) => [c.id, c]))
  const by = new Map<string, MonthReport['byCat'][number]>()
  const row = (id?: string) => {
    const k = id && cats.get(id) ? id : 'other'
    if (!by.has(k)) by.set(k, { id: k, name: cats.get(k)?.name ?? 'Other', color: cats.get(k)?.color ?? '#7f7f7f', amount: 0, prev: 0 })
    return by.get(k)!
  }
  for (const e of cur) row(e.categoryId).amount += e.amount
  for (const e of prev) row(e.categoryId).prev += e.amount
  const bySource = { task: 0, service: 0, subscription: 0, manual: 0, group: 0 } as MonthReport['bySource']
  for (const e of cur) bySource[e.source] += e.amount
  const days = diffDays(from, to) + 1
  const daily = Array.from({ length: days }, () => 0)
  for (const e of cur) daily[diffDays(from, e.date)] += e.amount
  return {
    month, from, to, income, spent, saved: income - spent, rate: income > 0 ? (income - spent) / income : 0,
    prevSpent: sum(prev), avg3: sum(past3.map((amount) => ({ amount }))) / 3,
    byCat: [...by.values()].filter((r) => r.amount || r.prev).sort((a, b) => b.amount - a.amount),
    bySource, top: [...cur].sort((a, b) => b.amount - a.amount).slice(0, 5), daily,
  }
}

/** Months that have any spending or income, newest first (always includes this month). */
export function reportMonths(st: State, ref = today()): string[] {
  const set = new Set<string>([ref.slice(0, 7)])
  for (const e of expenses(st)) set.add(e.date.slice(0, 7))
  for (const i of st.incomes) for (const r of i.receipts) set.add(r.date.slice(0, 7))
  return [...set].filter((m) => m <= ref.slice(0, 7)).sort().reverse()
}

export function goalInfo(g: SavingsGoal, ref = today()) {
  const saved = g.deposits.reduce((n, p) => n + p.amount, 0)
  const left = Math.max(0, g.target - saved)
  const pct = g.target > 0 ? Math.min(1, saved / g.target) : 0
  const daysLeft = g.targetDate ? diffDays(ref, g.targetDate) : null
  const monthsLeft = daysLeft === null ? null : Math.max(0, daysLeft / 30.4375)
  const perMonth = monthsLeft === null || left === 0 ? null : left / Math.max(1, Math.ceil(monthsLeft))
  // pace from the last 90 days of deposits
  const recent = g.deposits.filter((p) => diffDays(p.date, ref) <= 90).reduce((n, p) => n + p.amount, 0)
  // need about a month of history before a pace means anything
  const first = g.deposits.reduce<string | null>((m, p) => (m === null || p.date < m ? p.date : m), null)
  const enough = first !== null && diffDays(first, ref) >= 30
  const pace = enough ? recent / 3 : 0
  const eta = left === 0 ? ref : pace > 0 ? addDays(ref, Math.ceil((left / pace) * 30.4375)) : null
  return { saved, left, pct, daysLeft, perMonth, pace, eta, done: left === 0 && g.target > 0, late: !!(g.targetDate && eta && eta > g.targetDate) }
}
