// Net worth: what you own minus what you owe, and a month-by-month history of it.
import { addMonths, diffDays } from './dates.js'
import { ME, groupBalances, isOpen, personBalance } from './ledger.js'
import type { Asset, AssetType, NetWorthSnap, State } from './types.js'

const round2 = (n: number) => Math.round(n * 100) / 100

/** Yearly drop in value by kind of asset. */
export const DEPRECIATION: Record<AssetType, number> = { vehicle: 0.15, electronics: 0.25, appliance: 0.15, machine: 0.1, property: 0, other: 0.1 }
export const STALE_DAYS = 45

/** Whether an asset's value is a guess from its age rather than a figure you entered. */
export function isEstimated(a: Asset, depreciationOn: boolean) {
  return a.currentValue === undefined && !!a.purchasePrice && !!a.purchaseDate && depreciationOn && !a.noDepreciation && DEPRECIATION[a.type] > 0
}

export function assetValue(a: Asset, ref: string, depreciationOn: boolean): number {
  if (a.currentValue !== undefined && a.currentValue !== null) return Math.max(0, a.currentValue)
  if (a.purchasePrice && a.purchaseDate && depreciationOn && !a.noDepreciation) {
    const years = Math.max(0, diffDays(a.purchaseDate, ref) / 365.25)
    return Math.max(0, Math.round(a.purchasePrice * Math.pow(1 - DEPRECIATION[a.type], years)))
  }
  return a.purchasePrice ?? 0
}

export interface NetRow { key: string; label: string; amount: number; kind: 'own' | 'owe'; stale?: boolean; ref?: { type: 'account' | 'asset' | 'goals' | 'trading' | 'owed'; id: string } }
export interface NetWorth {
  total: number; assets: number; liabilities: number
  parts: { accounts: number; savings: number; trading: number; owedToYou: number; youOwe: number; assets: number; loans: number }
  rows: NetRow[]
}

export function netWorth(st: Pick<State, 'accounts' | 'savingsGoals' | 'trades' | 'people' | 'groups' | 'assets' | 'settings'>, ref: string): NetWorth {
  const rows: NetRow[] = []
  let accounts = 0, loans = 0
  for (const a of st.accounts ?? []) {
    if (a.archived) continue
    const stale = diffDays(a.asOf, ref) > STALE_DAYS
    if (a.liability) { loans += a.balance; rows.push({ key: a.id, label: a.name, amount: a.balance, kind: 'owe', stale, ref: { type: 'account', id: a.id } }) }
    else { accounts += a.balance; rows.push({ key: a.id, label: a.name, amount: a.balance, kind: 'own', stale, ref: { type: 'account', id: a.id } }) }
  }
  let savings = 0
  for (const g of st.savingsGoals ?? []) if (!g.accountId) savings += g.deposits.reduce((n, p) => n + p.amount, 0)
  let trading = 0
  for (const t of st.trades ?? []) {
    if (!isOpen(t)) continue
    const last = t.lastPrice ?? t.entryPrice
    trading += t.side === 'short' ? t.qty * (t.entryPrice - last) : t.qty * last
  }
  let owedToYou = 0, youOwe = 0
  for (const p of st.people ?? []) {
    const b = personBalance(p)
    if (b > 0) owedToYou += b; else youOwe -= b
  }
  for (const g of st.groups ?? []) {
    const b = groupBalances(g)[ME] ?? 0
    if (b > 0) owedToYou += b; else if (b < 0) youOwe -= b
  }
  const on = st.settings?.netWorthDepreciation !== false
  let assets = 0
  for (const a of st.assets ?? []) {
    const v = assetValue(a, ref, on)
    assets += v
    if (v > 0) rows.push({ key: a.id, label: a.name, amount: v, kind: 'own', ref: { type: 'asset', id: a.id } })
  }
  savings = round2(savings); trading = round2(trading); owedToYou = round2(owedToYou); youOwe = round2(youOwe)
  accounts = round2(accounts); loans = round2(loans); assets = round2(assets)
  if (savings) rows.push({ key: 'savings', label: 'Savings goals', amount: savings, kind: 'own', ref: { type: 'goals', id: 'goals' } })
  if (trading) rows.push({ key: 'trading', label: 'Open trades', amount: trading, kind: 'own', ref: { type: 'trading', id: 'trading' } })
  if (owedToYou) rows.push({ key: 'owedToYou', label: 'Owed to you', amount: owedToYou, kind: 'own', ref: { type: 'owed', id: 'owed' } })
  if (youOwe) rows.push({ key: 'youOwe', label: 'You owe', amount: youOwe, kind: 'owe', ref: { type: 'owed', id: 'owed' } })
  const own = round2(accounts + savings + trading + owedToYou + assets)
  const owe = round2(loans + youOwe)
  return { total: round2(own - owe), assets: own, liabilities: owe, parts: { accounts, savings, trading, owedToYou, youOwe, assets, loans }, rows }
}

const monthOf = (d: string) => d.slice(0, 7)
export const prevMonth = (ref: string) => monthOf(addMonths(ref.slice(0, 7) + '-01', -1))

/** The snapshot for last month, taken the first time the app runs in a new month. */
export function snapshotIfDue(st: State, ref: string): NetWorthSnap | null {
  const id = prevMonth(ref)
  if ((st.netWorthSnaps ?? []).some((s) => s.id === id)) return null
  // a new user's first month has no "last month" yet: only save it if something existed before this month
  if (!hadDataBefore(st, monthOf(ref) + '-01')) return null
  const nw = netWorth(st, ref)
  if (!nw.rows.length) return null
  return { id, date: ref, total: nw.total, assets: nw.assets, liabilities: nw.liabilities, parts: { ...nw.parts } }
}

export interface SeriesPoint { month: string; total: number; live?: boolean }

/** Stored months in order, then this month's live figure. */
export function monthlySeries(st: State, ref: string, months = 24): SeriesPoint[] {
  const cur = monthOf(ref)
  const pts: SeriesPoint[] = (st.netWorthSnaps ?? []).filter((s) => s.id < cur).sort((a, b) => (a.id < b.id ? -1 : 1)).map((s) => ({ month: s.id, total: s.total }))
  const nw = netWorth(st, ref)
  if (nw.rows.length) pts.push({ month: cur, total: nw.total, live: true })
  return pts.slice(-months)
}

/** True when any net-worth item is dated before `start` ('YYYY-MM-DD'). */
export function hadDataBefore(st: State, start: string): boolean {
  const before = (d?: string) => !!d && d.slice(0, 10) < start
  return (st.accounts ?? []).some((a) => before(a.createdAt) || before(a.asOf))
    || (st.savingsGoals ?? []).some((g) => g.deposits.some((p) => before(p.date)))
    || (st.trades ?? []).some((t) => !t.exitPrice && before(t.entryDate))
    || (st.people ?? []).some((p) => p.entries.some((e) => before(e.date)))
    || (st.assets ?? []).some((a) => before(a.purchaseDate) && (a.purchasePrice || a.currentValue))
}
