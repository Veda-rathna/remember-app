// L2/L3: life balance. How much attention each life area got lately, and which one is being neglected.
import { visibleAreas } from './areas.js'
import { addDays, addMonths, diffDays, monthKey, today } from './dates.js'
import { doneOn, plannedOn } from './habits.js'
import { goalProgress } from './goals.js'
import type { State } from './types.js'

export interface BalanceParts {
  tasks: { due: number; onTime: number }
  habits: { planned: number; done: number }
  goals: { avgPct: number; count: number }
}
export interface AreaBalance {
  id: string
  name: string
  color: string
  score: number | null
  parts: BalanceParts
  lastActivity?: string
  daysSince?: number
  neglected: boolean
}

export const NEGLECT_DAYS = 14
const W = { tasks: 0.5, habits: 0.25, goals: 0.25 }

function partsFor(st: State, areaId: string, from: string, to: string, ref: string): BalanceParts {
  let due = 0
  let onTime = 0
  for (const t of st.tasks) {
    if (t.areaId !== areaId || t.status === 'archived') continue
    for (const c of t.history) {
      if (c.skipped || c.dueDate < from || c.dueDate > to) continue
      due += 1 + (c.missed ?? 0)
      if (c.doneDate <= c.dueDate) onTime++
    }
    if (t.status === 'active' && !t.someday && t.dueDate && t.dueDate >= from && t.dueDate <= to && t.dueDate < ref) due++
  }
  let planned = 0
  let done = 0
  for (const h of st.habits ?? []) {
    if (h.areaId !== areaId || h.archived) continue
    for (let d = from; d <= to; d = addDays(d, 1)) {
      if (d < h.createdAt || !plannedOn(h, d)) continue
      planned++
      if (doneOn(h, d)) done++
    }
  }
  const goals = (st.goals ?? []).filter((g) => g.areaId === areaId && !g.done && g.createdAt <= to)
  const avgPct = goals.length ? goals.reduce((n, g) => n + goalProgress(st, g, to).overall, 0) / goals.length : 0
  return { tasks: { due, onTime }, habits: { planned, done }, goals: { avgPct, count: goals.length } }
}

/** 0-100, or null when nothing to measure. Weights renormalised over the parts that have data. */
export function scoreOf(p: BalanceParts): number | null {
  let sum = 0
  let w = 0
  if (p.tasks.due > 0) { sum += W.tasks * (p.tasks.onTime / p.tasks.due); w += W.tasks }
  if (p.habits.planned > 0) { sum += W.habits * (p.habits.done / p.habits.planned); w += W.habits }
  if (p.goals.count > 0) { sum += W.goals * Math.min(1, p.goals.avgPct); w += W.goals }
  return w ? Math.round((sum / w) * 100) : null
}

function lastActivityOf(st: State, areaId: string): string | undefined {
  let last = ''
  const bump = (d?: string) => { if (d && d > last) last = d }
  for (const t of st.tasks) if (t.areaId === areaId) for (const c of t.history) if (!c.skipped) bump(c.doneDate)
  for (const h of st.habits ?? []) if (h.areaId === areaId) for (const [d, n] of Object.entries(h.log)) if (n > 0) bump(d)
  for (const f of st.focusSessions ?? []) if (f.areaId === areaId) bump(today(new Date(f.start)))
  return last || undefined
}

function hasOpenItems(st: State, areaId: string, before?: string): boolean {
  const old = (c?: string) => !before || (!!c && c.slice(0, 10) <= before)
  return st.tasks.some((t) => t.areaId === areaId && t.status === 'active' && old(t.createdAt))
    || (st.habits ?? []).some((h) => h.areaId === areaId && !h.archived && old(h.createdAt))
    || (st.goals ?? []).some((g) => g.areaId === areaId && !g.done && old(g.createdAt))
}

export function areaBalance(st: State, ref = today(), days = 30): AreaBalance[] {
  const from = addDays(ref, -(days - 1))
  return visibleAreas(st).map((a) => {
    const parts = partsFor(st, a.id, from, ref, ref)
    const lastActivity = lastActivityOf(st, a.id)
    const daysSince = lastActivity ? Math.max(0, diffDays(lastActivity, ref)) : undefined
    const neglected = daysSince !== undefined ? daysSince >= NEGLECT_DAYS : hasOpenItems(st, a.id, addDays(ref, -NEGLECT_DAYS))
    return { id: a.id, name: a.name, color: a.color, score: scoreOf(parts), parts, ...(lastActivity ? { lastActivity, daysSince } : {}), neglected }
  })
}

/** Monthly scores per area for the last `months` calendar months (oldest first). */
export function balanceHistory(st: State, ref = today(), months = 6): { id: string; name: string; color: string; points: { month: string; score: number | null }[] }[] {
  const spans = Array.from({ length: months }, (_, i) => {
    const first = addMonths(ref.slice(0, 8) + '01', -(months - 1 - i))
    const last = i === months - 1 ? ref : addDays(addMonths(first, 1), -1)
    return { month: monthKey(first), first, last }
  })
  return visibleAreas(st).map((a) => ({ id: a.id, name: a.name, color: a.color, points: spans.map((s) => ({ month: s.month, score: scoreOf(partsFor(st, a.id, s.first, s.last, ref)) })) }))
}

/** L3: the one most neglected area that still has open items. */
export function nudgeArea(st: State, ref = today()): { areaId: string; name: string; days: number } | undefined {
  if (st.settings.areaNudge === false) return undefined
  const cands = areaBalance(st, ref).filter((b) => b.neglected && hasOpenItems(st, b.id))
  if (!cands.length) return undefined
  // longest quiet first; areas never touched rank above all
  const key = (b: AreaBalance) => b.daysSince ?? 100000
  const b = cands.sort((x, y) => key(y) - key(x) || (x.score ?? 101) - (y.score ?? 101))[0]
  return { areaId: b.id, name: b.name, days: b.daysSince ?? 0 }
}
