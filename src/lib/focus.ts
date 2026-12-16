// Focus (Pomodoro) timer: pure state so it survives reloads and tab switches.
import { today } from './dates.js'
import { uid } from './engine.js'
import type { FocusSession, Settings, Task } from './types.js'

export type FocusMode = 'focus' | 'short' | 'long'
export interface Timer {
  mode: FocusMode
  running: boolean
  /** epoch ms when the current run ends (while running) */
  endsAt?: number
  /** ms left (while paused) */
  leftMs: number
  /** ms actually run in the current focus period */
  ranMs: number
  /** epoch ms when the current focus period first started */
  startedAt?: number
  /** focus periods finished in this cycle */
  round: number
  taskId?: string
}

export const ROUNDS = 4
export const lengthMs = (mode: FocusMode, s: Partial<Settings>) =>
  (mode === 'focus' ? s.focusMin ?? 25 : mode === 'short' ? s.shortBreakMin ?? 5 : s.longBreakMin ?? 15) * 60_000

export const newTimer = (s: Partial<Settings>, taskId?: string): Timer => ({ mode: 'focus', running: false, leftMs: lengthMs('focus', s), ranMs: 0, round: 0, taskId })

export const remaining = (t: Timer, now = Date.now()) => (t.running && t.endsAt ? Math.max(0, t.endsAt - now) : t.leftMs)

export function start(t: Timer, now = Date.now()): Timer {
  if (t.running) return t
  return { ...t, running: true, endsAt: now + t.leftMs, startedAt: t.startedAt ?? now }
}

export function pause(t: Timer, now = Date.now()): Timer {
  if (!t.running) return t
  const left = remaining(t, now)
  return { ...t, running: false, endsAt: undefined, leftMs: left, ranMs: t.ranMs + (t.leftMs - left) }
}

/** Time run so far in this focus period, in ms. */
export const ranSoFar = (t: Timer, now = Date.now()) => t.ranMs + (t.running ? t.leftMs - remaining(t, now) : 0)

/** Moves to the next period. Returns the session to log when a focus period ends (finished or stopped). */
export function advance(t: Timer, s: Partial<Settings>, now = Date.now(), completed = true, task?: Pick<Task, 'id' | 'title' | 'categoryId' | 'areaId'>): { timer: Timer; session?: FocusSession } {
  let session: FocusSession | undefined
  if (t.mode === 'focus') {
    // the time actually run, so pauses and early stops are not counted
    const minutes = Math.round(ranSoFar(t, now) / 60_000)
    if (minutes >= 1) session = { id: uid(), taskId: task?.id, title: task?.title ?? 'Focus', categoryId: task?.categoryId, ...(task?.areaId ? { areaId: task.areaId } : {}), start: new Date(t.startedAt ?? now).toISOString(), minutes, completed }
  }
  const round = t.mode === 'focus' && completed ? t.round + 1 : t.round
  const mode: FocusMode = t.mode !== 'focus' ? 'focus' : !completed ? 'focus' : round % ROUNDS === 0 ? 'long' : 'short'
  return { timer: { mode, running: false, leftMs: lengthMs(mode, s), ranMs: 0, round: mode === 'focus' && t.mode === 'long' ? 0 : round, taskId: t.taskId }, session }
}

export const fmtClock = (ms: number) => {
  const s = Math.ceil(ms / 1000)
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

export const fmtDuration = (min: number) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}`)

export function minutesByTask(sessions: FocusSession[]): Map<string, number> {
  const m = new Map<string, number>()
  for (const s of sessions) if (s.taskId) m.set(s.taskId, (m.get(s.taskId) ?? 0) + s.minutes)
  return m
}

export const focusToday = (sessions: FocusSession[], ref = today()) => sessions.filter((s) => today(new Date(s.start)) === ref).reduce((n, s) => n + s.minutes, 0)
