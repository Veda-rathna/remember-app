// Money between people: who owes you, shared-expense groups (trips), and the trading journal.
import { parseAmountText } from './inputs.js'
import type { ExpenseGroup, GroupExpense, MoneyPerson, PersonEntry, PersonEntryKind, Trade } from './types.js'

export const ME = 'me'

const cents = (n: number) => Math.round(n * 100)
const round2 = (n: number) => Math.round(n * 100) / 100

/* ---------- people ---------- */

/** +1 when the entry makes them owe you more, -1 when it makes you owe them more. */
export const ENTRY_SIGN: Record<PersonEntryKind, 1 | -1> = { lent: 1, paid: 1, repaid: -1, borrowed: -1 }

/** > 0: they owe you. < 0: you owe them. */
export function personBalance(p: Pick<MoneyPerson, 'entries'>): number {
  return round2(p.entries.reduce((n, e) => n + ENTRY_SIGN[e.kind] * e.amount, 0))
}

/** Totals over everyone: what people owe you and what you owe people. */
export function peopleTotals(people: MoneyPerson[]) {
  let owedToMe = 0, iOwe = 0
  for (const p of people) {
    const b = personBalance(p)
    if (b > 0) owedToMe += b
    else iOwe -= b
  }
  return { owedToMe: round2(owedToMe), iOwe: round2(iOwe) }
}

/** The entry kind that clears a balance: they pay you back, or you pay them back. */
export const settleKind = (balance: number): PersonEntryKind => (balance > 0 ? 'repaid' : 'paid')

/** Entries newest first (same day: the one added last first). */
export function sortedEntries(entries: PersonEntry[]) {
  return entries.map((e, i) => ({ e, i })).sort((a, b) => (a.e.date === b.e.date ? b.i - a.i : a.e.date < b.e.date ? 1 : -1)).map((x) => x.e)
}

/* ---------- groups ---------- */

/**
 * How an expense is shared, member id -> amount. Exact shares win; otherwise an equal split
 * among `among` (all members when empty), worked out in paise so the parts add up exactly.
 */
export function expenseShares(x: GroupExpense, members: string[]): Record<string, number> {
  if (x.kind === 'settle') return {}
  if (x.shares && Object.keys(x.shares).length) {
    const out: Record<string, number> = {}
    for (const [k, v] of Object.entries(x.shares)) if (v) out[k] = v
    return out
  }
  const who = (x.among?.length ? x.among : members).filter((m) => members.includes(m))
  if (!who.length) return {}
  const total = cents(x.amount)
  const base = Math.floor(total / who.length)
  let extra = total - base * who.length
  const out: Record<string, number> = {}
  for (const m of who) { out[m] = (base + (extra > 0 ? 1 : 0)) / 100; if (extra > 0) extra-- }
  return out
}

/** Net per member: > 0 the group owes them, < 0 they owe the group. */
export function groupBalances(g: ExpenseGroup): Record<string, number> {
  const ids = g.members.map((m) => m.id)
  const net: Record<string, number> = Object.fromEntries(ids.map((m) => [m, 0]))
  for (const x of g.expenses) {
    if (!(x.paidBy in net)) net[x.paidBy] = 0
    if (x.kind === 'settle') {
      if (!x.to) continue
      if (!(x.to in net)) net[x.to] = 0
      net[x.paidBy] += cents(x.amount)
      net[x.to] -= cents(x.amount)
      continue
    }
    net[x.paidBy] += cents(x.amount)
    for (const [m, v] of Object.entries(expenseShares(x, ids))) net[m] = (net[m] ?? 0) - cents(v)
  }
  for (const k of Object.keys(net)) net[k] = net[k] / 100
  return net
}

export interface Transfer { from: string; to: string; amount: number }

/** The fewest simple payments that settle everyone up (largest debtor pays largest creditor). */
export function settleUp(net: Record<string, number>): Transfer[] {
  const cred = Object.entries(net).map(([id, v]) => ({ id, c: cents(v) })).filter((x) => x.c > 0).sort((a, b) => b.c - a.c)
  const debt = Object.entries(net).map(([id, v]) => ({ id, c: -cents(v) })).filter((x) => x.c > 0).sort((a, b) => b.c - a.c)
  const out: Transfer[] = []
  let i = 0, j = 0
  while (i < debt.length && j < cred.length) {
    const pay = Math.min(debt[i].c, cred[j].c)
    if (pay > 0) out.push({ from: debt[i].id, to: cred[j].id, amount: pay / 100 })
    debt[i].c -= pay
    cred[j].c -= pay
    if (debt[i].c === 0) i++
    if (cred[j].c === 0) j++
  }
  return out
}

/** Spent by the whole group (settlements not counted). */
export const groupTotal = (g: ExpenseGroup) => round2(g.expenses.reduce((n, x) => n + (x.kind === 'expense' ? x.amount : 0), 0))

/** Your own part of every expense. */
export function myGroupShare(g: ExpenseGroup) {
  const ids = g.members.map((m) => m.id)
  return round2(g.expenses.reduce((n, x) => n + (expenseShares(x, ids)[ME] ?? 0), 0))
}

/** Per member: how much they paid and how much of the spending was theirs. */
export function memberSummary(g: ExpenseGroup) {
  const ids = g.members.map((m) => m.id)
  const paid: Record<string, number> = {}, share: Record<string, number> = {}
  for (const x of g.expenses) {
    if (x.kind !== 'expense') continue
    paid[x.paidBy] = round2((paid[x.paidBy] ?? 0) + x.amount)
    for (const [m, v] of Object.entries(expenseShares(x, ids))) share[m] = round2((share[m] ?? 0) + v)
  }
  return { paid, share }
}

/** A member can be removed only while nothing in the group mentions them. */
export function memberInUse(g: ExpenseGroup, id: string) {
  return g.expenses.some((x) => x.paidBy === id || x.to === id || x.among?.includes(id) || (x.shares && id in x.shares))
}

/**
 * Reads a quick entry like "Dinner 1800", "1800 dinner", "Petrol 2.5k" or just "450".
 * The amount is the first or last word that reads as an amount.
 */
export function parseQuickExpense(text: string): { title: string; amount: number } | null {
  const clean = text.trim()
    .replace(/(₹|\brs\.?|\binr)\s+(?=\d)/gi, '')
    .replace(/(\d)\s+(k|thousand|l|lac|lakh|lakhs|cr|crore|crores)\b/gi, '$1$2')
  const words = clean.split(/\s+/).filter(Boolean)
  if (!words.length) return null
  const amt = (w: string) => { const v = parseAmountText(w); return typeof v === 'number' && v > 0 ? v : null }
  const last = amt(words[words.length - 1])
  if (last) return { title: words.slice(0, -1).join(' ') || 'Expense', amount: last }
  const first = amt(words[0])
  if (first) return { title: words.slice(1).join(' ') || 'Expense', amount: first }
  return null
}

/* ---------- trading ---------- */

const dir = (t: Trade) => (t.side === 'short' ? -1 : 1)
export const isOpen = (t: Trade) => t.exitPrice === undefined || t.exitPrice === null
export const invested = (t: Trade) => round2(t.entryPrice * t.qty)

/** Profit after charges: booked for closed trades, on paper (last price) for open ones. */
export function tradePnl(t: Trade): number | undefined {
  const price = isOpen(t) ? t.lastPrice : t.exitPrice
  if (price === undefined || price === null) return undefined
  return round2((price - t.entryPrice) * t.qty * dir(t) - (t.fees ?? 0))
}

export function tradeReturn(t: Trade) {
  const p = tradePnl(t)
  const base = invested(t)
  return p === undefined || !base ? undefined : p / base
}

/**
 * Close all or part of an open trade. A part close splits it: the closed part becomes its own
 * trade, charges already paid are shared by quantity, and the exit charges go to the closed part.
 */
export function closeTrade(t: Trade, qty: number, price: number, date: string, exitFees: number, newId: string): { closed: Trade; open?: Trade } {
  const q = Math.min(qty, t.qty)
  if (q >= t.qty) return { closed: { ...t, exitPrice: price, exitDate: date, fees: round2((t.fees ?? 0) + exitFees), lastPrice: undefined } }
  const part = q / t.qty
  const feesPart = round2((t.fees ?? 0) * part)
  return {
    closed: { ...t, id: newId, qty: q, exitPrice: price, exitDate: date, fees: round2(feesPart + exitFees), lastPrice: undefined },
    open: { ...t, qty: round2(t.qty - q), fees: round2((t.fees ?? 0) - feesPart) },
  }
}

export function tradeStats(trades: Trade[]) {
  const closed = trades.filter((t) => !isOpen(t))
  const open = trades.filter(isOpen)
  const pnls = closed.map((t) => tradePnl(t) ?? 0)
  const wins = pnls.filter((p) => p > 0), losses = pnls.filter((p) => p < 0)
  const sum = (xs: number[]) => round2(xs.reduce((n, x) => n + x, 0))
  const byMonth = new Map<string, number>()
  for (const t of closed) { const m = (t.exitDate ?? t.entryDate).slice(0, 7); byMonth.set(m, round2((byMonth.get(m) ?? 0) + (tradePnl(t) ?? 0))) }
  const bySymbol = new Map<string, { pnl: number; trades: number }>()
  for (const t of closed) {
    const k = t.symbol.toUpperCase()
    const r = bySymbol.get(k) ?? { pnl: 0, trades: 0 }
    bySymbol.set(k, { pnl: round2(r.pnl + (tradePnl(t) ?? 0)), trades: r.trades + 1 })
  }
  const unpriced = open.filter((t) => t.lastPrice === undefined || t.lastPrice === null).length
  return {
    realized: sum(pnls),
    unrealized: sum(open.map((t) => tradePnl(t) ?? 0)),
    unpriced,
    fees: sum(trades.map((t) => t.fees ?? 0)),
    openCount: open.length,
    openInvested: sum(open.map(invested)),
    closedCount: closed.length,
    wins: wins.length,
    losses: losses.length,
    winRate: closed.length ? wins.length / closed.length : 0,
    avgWin: wins.length ? sum(wins) / wins.length : 0,
    avgLoss: losses.length ? sum(losses) / losses.length : 0,
    /** gross profit / gross loss; Infinity when there are no losses */
    profitFactor: losses.length ? sum(wins) / -sum(losses) : wins.length ? Infinity : 0,
    best: pnls.length ? Math.max(...pnls) : 0,
    worst: pnls.length ? Math.min(...pnls) : 0,
    byMonth: [...byMonth].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([month, pnl]) => ({ month, pnl })),
    bySymbol: [...bySymbol].map(([symbol, r]) => ({ symbol, ...r })).sort((a, b) => b.pnl - a.pnl),
  }
}
