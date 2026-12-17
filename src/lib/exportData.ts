// Turns the app state into plain tables for Excel and PDF export. Pure: no DOM, no libraries.
import { addDays, today, unitLabel } from './dates.js'
import { expenses } from './engine.js'
import { budgetInfo, incomeIn, inRange, periodRange, type Range } from './finance.js'
import { goalProgress, HABIT_WINDOW } from './goals.js'
import { doneOn, plannedOn } from './habits.js'
import { ME, isOpen, personBalance, sortedEntries, tradePnl } from './ledger.js'
import { assetValue, monthlySeries, netWorth } from './networth.js'
import { RENEWAL_KINDS } from './renewals.js'
import { goalInfo } from './bills.js'
import type { State, Recurrence } from './types.js'

export type ColType = 'string' | 'number' | 'date' | 'money'
export type Cell = string | number | null
export interface SheetColumn { key: string; header: string; type: ColType; width: number }
export interface Sheet { name: string; columns: SheetColumn[]; rows: Record<string, Cell>[] }

const round2 = (n: number) => Math.round(n * 100) / 100
const col = (key: string, header: string, type: ColType = 'string', width = 16): SheetColumn => ({ key, header, type, width })

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/** Plain words for how a task or bill repeats. */
export function repeatText(r?: Recurrence): string {
  if (!r) return ''
  if (r.weekdays?.length === 5 && r.every === 1) return 'Weekdays'
  if (r.weekdays?.length === 2 && r.every === 1) return 'Weekends'
  if (r.weekdays?.length) return `${r.weekdays.map((d) => WEEKDAYS[d]).join(', ')}`
  if (r.every === 1) return { day: 'Daily', week: 'Weekly', month: 'Monthly', year: 'Yearly' }[r.unit]
  return `Every ${unitLabel(r.every, r.unit)}`
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const inR = (d: string | undefined, r?: Range) => !r || (!!d && inRange(d, r))

export function sheets(st: State, range?: Range, ref = today()): Sheet[] {
  const cat = new Map((st.categories ?? []).map((c) => [c.id, c.name]))
  const catName = (id?: string) => (id ? cat.get(id) ?? '' : '')
  const out: Sheet[] = []
  const add = (name: string, columns: SheetColumn[], rows: Record<string, Cell>[]) => { if (rows.length) out.push({ name, columns, rows }) }
  const goalName = new Map((st.goals ?? []).map((g) => [g.id, g.name]))
  const assetName = new Map((st.assets ?? []).map((a) => [a.id, a.name]))

  add('Tasks', [
    col('title', 'Task', 'string', 32), col('category', 'Category'), col('priority', 'Priority', 'string', 10), col('status', 'Status', 'string', 10),
    col('due', 'Due date', 'date', 13), col('time', 'Time', 'string', 8), col('repeat', 'Repeats', 'string', 16), col('amount', 'Amount', 'money', 12),
    col('goal', 'Goal'), col('tags', 'Tags'), col('notes', 'Notes', 'string', 40),
  ], (st.tasks ?? []).map((t) => ({
    title: t.title, category: catName(t.categoryId), priority: cap(t.priority), status: cap(t.status),
    due: t.dueDate ?? null, time: t.dueTime ?? '', repeat: repeatText(t.recurrence), amount: t.amount ?? null,
    goal: t.goalId ? goalName.get(t.goalId) ?? '' : '', tags: (t.tags ?? []).join(', '), notes: t.notes ?? '',
  })))

  const bills: Record<string, Cell>[] = []
  for (const t of st.tasks ?? []) if (t.amount && t.status === 'active') bills.push({ name: t.title, amount: t.amount, next: t.dueDate ?? null, repeat: repeatText(t.recurrence), autopay: t.autopay ? 'Yes' : 'No' })
  for (const s of st.subscriptions ?? []) if (s.status !== 'cancelled') bills.push({ name: s.name, amount: s.amount, next: s.nextRenewal, repeat: `Every ${unitLabel(s.cycleEvery, s.cycleUnit)}`, autopay: s.autopay ? 'Yes' : 'No' })
  add('Bills', [col('name', 'Bill', 'string', 30), col('amount', 'Amount', 'money', 12), col('next', 'Next date', 'date', 13), col('repeat', 'Repeats', 'string', 16), col('autopay', 'Autopay', 'string', 9)], bills)

  add('Expenses', [col('date', 'Date', 'date', 13), col('amount', 'Amount', 'money', 12), col('category', 'Category'), col('note', 'Note', 'string', 34), col('source', 'Source', 'string', 14)],
    expenses(st).filter((e) => inR(e.date, range)).map((e) => ({
      date: e.date, amount: e.amount, category: catName(e.categoryId), note: e.label,
      source: { task: 'Task cost', service: 'Service', subscription: 'Subscription', manual: 'Manual', group: 'Group share' }[e.source],
    })))

  const receipts = (st.incomes ?? []).flatMap((i) => i.receipts.filter((p) => inR(p.date, range)).map((p) => ({ date: p.date, source: i.name, type: cap(i.type), amount: p.amount })))
    .sort((a, b) => (a.date < b.date ? 1 : -1))
  add('Income', [col('date', 'Date', 'date', 13), col('source', 'Source', 'string', 26), col('type', 'Type', 'string', 12), col('amount', 'Amount', 'money', 12)], receipts)

  const kindWord = { gift: 'Gift', family: 'From family', refund: 'Refund', cashback: 'Cashback', reimbursed: 'Reimbursed', other: 'Other' }
  add('Received', [col('date', 'Date', 'date', 13), col('kind', 'Kind', 'string', 14), col('from', 'From', 'string', 22), col('amount', 'Amount', 'money', 12), col('note', 'Note', 'string', 30)],
    (st.received ?? []).filter((x) => inR(x.date, range)).sort((a, b) => (a.date < b.date ? 1 : -1))
      .map((x) => ({ date: x.date, kind: kindWord[x.kind] ?? x.kind, from: x.from ?? '', amount: x.amount, note: x.note ?? '' })))

  add('Subscriptions', [col('name', 'Name', 'string', 28), col('amount', 'Amount', 'money', 12), col('cycle', 'Every', 'string', 12), col('next', 'Next date', 'date', 13), col('status', 'Status', 'string', 10), col('category', 'Category'), col('autopay', 'Autopay', 'string', 9)],
    (st.subscriptions ?? []).map((s) => ({ name: s.name, amount: s.amount, cycle: unitLabel(s.cycleEvery, s.cycleUnit), next: s.nextRenewal, status: cap(s.status), category: catName(s.categoryId), autopay: s.autopay ? 'Yes' : 'No' })))

  add('Budgets', [col('name', 'Budget', 'string', 26), col('category', 'Category'), col('period', 'Period', 'string', 10), col('limit', 'Limit', 'money', 12), col('spent', 'Spent this period', 'money', 16), col('left', 'Left', 'money', 12), col('warn', 'Warn at (%)', 'number', 11)],
    (st.budgets ?? []).map((b) => {
      const i = budgetInfo(st, b, ref)
      return { name: b.name, category: b.categoryId ? catName(b.categoryId) : 'All spending', period: cap(b.period), limit: round2(i.limit), spent: round2(i.spent), left: round2(i.left), warn: Math.round((b.warnAt ?? 0.8) * 100) }
    }))

  add('Savings', [col('goal', 'Goal', 'string', 28), col('target', 'Target', 'money', 14), col('saved', 'Saved', 'money', 14), col('date', 'Target date', 'date', 13)],
    (st.savingsGoals ?? []).map((g) => ({ goal: g.name, target: g.target, saved: round2(goalInfo(g, ref).saved), date: g.targetDate ?? null })))

  add('Owed', [col('person', 'Person', 'string', 26), col('balance', 'Balance', 'money', 14), col('due', 'Due date', 'date', 13), col('note', 'Note', 'string', 30)],
    (st.people ?? []).map((p) => ({ person: p.name, balance: personBalance(p), due: p.dueDate ?? null, note: p.note ?? '' })))
  const entryLabel = { lent: 'You lent', repaid: 'They repaid', borrowed: 'You borrowed', paid: 'You repaid' }
  add('Owed entries', [col('person', 'Person', 'string', 26), col('date', 'Date', 'date', 13), col('kind', 'Kind', 'string', 14), col('amount', 'Amount', 'money', 12), col('note', 'Note', 'string', 30)],
    (st.people ?? []).flatMap((p) => sortedEntries(p.entries).map((e) => ({ person: p.name, date: e.date, kind: entryLabel[e.kind], amount: e.amount, note: e.note ?? '' }))))

  const groupRows: Record<string, Cell>[] = []
  for (const g of st.groups ?? []) {
    const who = new Map(g.members.map((m) => [m.id, m.id === ME ? 'You' : m.name]))
    for (const x of g.expenses) if (inR(x.date, range)) groupRows.push({ group: g.name, date: x.date, title: x.title, amount: x.amount, paidBy: who.get(x.paidBy) ?? '', kind: x.kind === 'settle' ? 'Settlement' : 'Expense' })
  }
  add('Groups', [col('group', 'Group', 'string', 22), col('date', 'Date', 'date', 13), col('title', 'Title', 'string', 28), col('amount', 'Amount', 'money', 12), col('paidBy', 'Paid by', 'string', 16), col('kind', 'Kind', 'string', 12)], groupRows)

  const marketLabel = { stocks: 'Stocks', fno: 'F&O', crypto: 'Crypto', forex: 'Forex', commodity: 'Commodity', mf: 'Mutual funds', other: 'Other' }
  add('Trading', [col('symbol', 'Symbol', 'string', 14), col('market', 'Market', 'string', 13), col('side', 'Side', 'string', 8), col('qty', 'Quantity', 'number', 10), col('entry', 'Entry price', 'money', 12), col('exit', 'Exit price', 'money', 12),
    col('entryDate', 'Entry date', 'date', 13), col('exitDate', 'Exit date', 'date', 13), col('fees', 'Fees', 'money', 10), col('pnl', 'Profit or loss', 'money', 14)],
  (st.trades ?? []).filter((t) => !range || inR(t.entryDate, range) || inR(t.exitDate, range)).map((t) => ({
    symbol: t.symbol, market: marketLabel[t.market], side: t.side === 'short' ? 'Short' : 'Long', qty: t.qty, entry: t.entryPrice,
    exit: isOpen(t) ? null : t.exitPrice ?? null, entryDate: t.entryDate, exitDate: t.exitDate ?? null, fees: t.fees ?? null, pnl: tradePnl(t) ?? null,
  })))

  const dep = st.settings?.netWorthDepreciation !== false
  add('Assets', [col('name', 'Name', 'string', 26), col('type', 'Type', 'string', 12), col('make', 'Make'), col('model', 'Model'), col('id', 'Identifier', 'string', 18), col('date', 'Purchase date', 'date', 14), col('price', 'Price', 'money', 12), col('value', 'Current value', 'money', 14)],
    (st.assets ?? []).map((a) => ({ name: a.name, type: cap(a.type), make: a.make ?? '', model: a.model ?? '', id: a.identifier ?? '', date: a.purchaseDate ?? null, price: a.purchasePrice ?? null, value: round2(assetValue(a, ref, dep)) })))

  add('Renewals', [col('title', 'Title', 'string', 28), col('kind', 'Kind', 'string', 22), col('asset', 'Asset'), col('provider', 'Provider'), col('number', 'Number', 'string', 18), col('expires', 'Expires', 'date', 13), col('cost', 'Cost', 'money', 12), col('status', 'Status', 'string', 12)],
    (st.renewals ?? []).map((r) => ({ title: r.title, kind: RENEWAL_KINDS[r.kind]?.label ?? r.kind, asset: r.assetId ? assetName.get(r.assetId) ?? '' : '', provider: r.provider ?? '', number: r.number ?? '', expires: r.expires, cost: r.cost ?? null,
      status: r.notRenewing ? 'Not renewing' : r.expires < ref ? 'Expired' : 'Active' })))

  add('Habits', [col('name', 'Habit', 'string', 26), col('days', 'Days', 'string', 22), col('time', 'Time', 'string', 8), col('done', `Done, last ${HABIT_WINDOW} days`, 'number', 18)],
    (st.habits ?? []).filter((h) => !h.archived).map((h) => {
      let done = 0
      for (let k = 0; k < HABIT_WINDOW; k++) { const d = addDays(ref, -k); if (d >= h.createdAt && plannedOn(h, d) && doneOn(h, d)) done++ }
      return { name: h.name, days: h.days?.length ? h.days.map((d) => WEEKDAYS[d]).join(', ') : 'Every day', time: h.time ?? '', done }
    }))

  add('Goals', [col('name', 'Goal', 'string', 28), col('date', 'Target date', 'date', 13), col('pct', 'Progress (%)', 'number', 13)],
    (st.goals ?? []).map((g) => ({ name: g.name, date: g.targetDate ?? null, pct: Math.round(goalProgress(st, g, ref).overall * 100) })))

  const nwRows = monthlySeries(st, ref, 600).map((p) => {
    const snap = (st.netWorthSnaps ?? []).find((s) => s.id === p.month)
    const a = p.live || !snap ? netWorth(st, ref) : null
    return { month: p.month, total: p.total, owned: snap && !p.live ? snap.assets : a?.assets ?? 0, owed: snap && !p.live ? snap.liabilities : a?.liabilities ?? 0 }
  })
  add('Net worth', [col('month', 'Month', 'string', 12), col('total', 'Net worth', 'money', 14), col('owned', 'Owned', 'money', 14), col('owed', 'Owed', 'money', 14)], nwRows)

  return out
}

/* ---------- monthly report ---------- */

export interface MonthReport {
  month: string
  range: Range
  income: number
  spent: number
  byCategory: { name: string; amount: number; pct: number }[]
  budgets: { name: string; limit: number; spent: number; left: number; pct: number }[]
  billsPaid: { name: string; date: string; amount: number }[]
  billsDue: { name: string; date: string; amount: number }[]
  netWorth?: number
  topExpenses: { date: string; label: string; amount: number }[]
}

export function monthReport(st: State, month: string, ref = today()): MonthReport {
  const range = periodRange('month', `${month}-01`)
  const all = expenses(st).filter((e) => inRange(e.date, range))
  const spent = round2(all.reduce((n, e) => n + e.amount, 0))
  const income = round2(incomeIn(st, range).reduce((n, p) => n + p.amount, 0))
  const cat = new Map((st.categories ?? []).map((c) => [c.id, c.name]))
  const by = new Map<string, number>()
  for (const e of all) { const k = (e.categoryId && cat.get(e.categoryId)) || 'No category'; by.set(k, (by.get(k) ?? 0) + e.amount) }
  const byCategory = [...by].map(([name, amount]) => ({ name, amount: round2(amount), pct: spent ? Math.round((amount / spent) * 100) : 0 })).sort((a, b) => b.amount - a.amount)
  // budgets measured as at the end of the month, or today for the current month
  const at = ref > range.to ? range.to : ref < range.from ? range.from : ref
  const budgets = (st.budgets ?? []).map((b) => {
    const i = budgetInfo(st, b, at)
    return { name: b.name, limit: round2(i.limit), spent: round2(i.spent), left: round2(i.left), pct: Math.round(i.pct * 100) }
  })
  const billsPaid: MonthReport['billsPaid'] = []
  const billsDue: MonthReport['billsDue'] = []
  for (const t of st.tasks ?? []) {
    if (!t.amount) continue
    for (const c of t.history) if (!c.skipped && inRange(c.doneDate, range)) billsPaid.push({ name: t.title, date: c.doneDate, amount: c.cost ?? t.amount })
    if (t.status === 'active' && t.dueDate && inRange(t.dueDate, range)) billsDue.push({ name: t.title, date: t.dueDate, amount: t.amount })
  }
  for (const s of st.subscriptions ?? []) {
    for (const p of s.payments) if (inRange(p.date, range)) billsPaid.push({ name: s.name, date: p.date, amount: p.amount })
    if ((s.status === 'active' || s.status === 'trial') && inRange(s.nextRenewal, range)) billsDue.push({ name: s.name, date: s.nextRenewal, amount: s.amount })
  }
  billsPaid.sort((a, b) => a.date.localeCompare(b.date))
  billsDue.sort((a, b) => a.date.localeCompare(b.date))
  const snap = (st.netWorthSnaps ?? []).find((s) => s.id === month)
  const live = month === ref.slice(0, 7) ? netWorth(st, ref) : null
  const nw = snap ? snap.total : live?.rows.length ? live.total : undefined
  const topExpenses = [...all].sort((a, b) => b.amount - a.amount).slice(0, 10).map((e) => ({ date: e.date, label: e.label, amount: e.amount }))
  return { month, range, income, spent, byCategory, budgets, billsPaid, billsDue, ...(nw !== undefined ? { netWorth: nw } : {}), topExpenses }
}

