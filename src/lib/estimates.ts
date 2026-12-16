// T5: estimate vs actual time. Compares task lengths with how long tasks really took.
import type { State } from './types.js'

const r1 = (n: number) => Math.round(n * 10) / 10

/** Focus minutes logged on a task since its last completion (or since `sinceIso` when given). */
export function focusMinutesFor(st: State, taskId: string, sinceIso?: string): number {
  let since = sinceIso
  if (!since) {
    const last = st.tasks.find((t) => t.id === taskId)?.history[0]
    since = last?.doneDate
  }
  const from = since?.slice(0, 10)
  return st.focusSessions.filter((s) => s.taskId === taskId && (!from || s.start.slice(0, 10) > from)).reduce((n, s) => n + s.minutes, 0)
}

export interface EstimateStats { count: number; estimateMin: number; actualMin: number; ratio: number; byArea: { areaId: string; ratio: number; count: number }[] }

/** Completions done in [from, to] (YYYY-MM-DD) that have both an estimate and an actual time. */
export function estimateStats(st: State, from: string, to: string): EstimateStats {
  let count = 0, est = 0, act = 0
  const areas = new Map<string, { e: number; a: number; n: number }>()
  for (const t of st.tasks) for (const c of t.history) {
    if (!c.estimateMin || !c.actualMin || c.skipped || c.doneDate < from || c.doneDate > to) continue
    count++; est += c.estimateMin; act += c.actualMin
    const k = t.areaId ?? ''
    const a = areas.get(k) ?? { e: 0, a: 0, n: 0 }
    a.e += c.estimateMin; a.a += c.actualMin; a.n++
    areas.set(k, a)
  }
  const byArea = [...areas].filter(([k]) => k).map(([areaId, v]) => ({ areaId, ratio: r1(v.a / v.e), count: v.n })).sort((x, y) => y.count - x.count)
  return { count, estimateMin: est, actualMin: act, ratio: est ? r1(act / est) : 0, byArea }
}

/** Overall stats across all time. */
export const estimateStatsAll = (st: State) => estimateStats(st, '0000-01-01', '9999-12-31')

/** How much to stretch task lengths: ratio clamped to [1, 2] with at least 5 samples and the setting on, else 1. */
export function padFactor(st: State): number {
  if (!st.settings.estimatePad) return 1
  const s = estimateStatsAll(st)
  return s.count >= 5 ? Math.min(2, Math.max(1, s.ratio)) : 1
}

/** Settings line, or undefined while there is too little data. */
export function ratioLine(st: State): string | undefined {
  const s = estimateStatsAll(st)
  return s.count >= 5 ? `You take about ${s.ratio}x your estimate, from ${s.count} tasks` : undefined
}
