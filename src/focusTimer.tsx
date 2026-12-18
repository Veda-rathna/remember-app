// The focus timer lives in the app shell so it keeps running while you move between pages,
// and survives a reload (its state is kept on this device).
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { notify } from './lib/device'
import { advance, fmtDuration, lengthMs, newTimer, pause, remaining, start, type Timer } from './lib/focus'
import { useApp } from './ui'

export interface FocusApi {
  timer: Timer
  now: number
  left: number
  active: boolean
  start: (taskId?: string) => void
  pause: () => void
  stop: () => void
  skip: () => void
  reset: () => void
  setTask: (id: string | undefined) => void
  /** Sets the length of the current period (focus or break) in minutes; only while it has not started. */
  setLength: (min: number) => void
}
const FocusCtx = createContext<FocusApi | null>(null)
export const useFocus = () => useContext(FocusCtx)!

export function FocusProvider({ children }: { children: ReactNode }) {
  const { state, update, toast, user } = useApp()
  const key = `remember.focus.${user?.id ?? 'local'}`
  const s = state.settings
  const [timer, setTimerRaw] = useState<Timer>(() => { try { return JSON.parse(localStorage.getItem(key) || '') as Timer } catch { return newTimer(s) } })
  const [now, setNow] = useState(Date.now())
  const setTimer = useCallback((t: Timer) => { setTimerRaw(t); try { localStorage.setItem(key, JSON.stringify(t)) } catch { /* ignore */ } }, [key])

  const taskOf = useCallback((id?: string) => state.tasks.find((t) => t.id === id), [state.tasks])
  const finish = useCallback((t: Timer, completed: boolean) => {
    const { timer: next, session } = advance(t, s, Date.now(), completed, taskOf(t.taskId))
    if (session) update((d) => { d.focusSessions = [session, ...(d.focusSessions ?? [])].slice(0, 3000) })
    setTimer(next)
    if (completed) {
      const msg = t.mode === 'focus' ? `Focus done${session ? `: ${fmtDuration(session.minutes)}` : ''}. Time for a ${next.mode === 'long' ? 'long ' : ''}break.` : 'Break over. Ready to focus?'
      toast(msg)
      void notify(t.mode === 'focus' ? 'Focus session done' : 'Break over', msg, 'focus', '/?tab=track&focus=timer')
    } else if (session) toast(`Saved ${fmtDuration(session.minutes)} of focus`)
  }, [s, taskOf, update, setTimer, toast])

  // tick once a second while running; finish when time is up (also after coming back to the tab)
  useEffect(() => {
    if (!timer.running) return
    const tick = () => {
      const n = Date.now()
      setNow(n)
      if (remaining(timer, n) <= 0) finish(timer, true)
    }
    tick()
    const h = setInterval(tick, 1000)
    return () => clearInterval(h)
  }, [timer, finish])

  const api = useMemo<FocusApi>(() => ({
    timer, now, left: remaining(timer, now),
    active: timer.running || timer.leftMs < lengthMs(timer.mode, s),
    start: (taskId) => { setTimer(start(taskId !== undefined ? { ...timer, taskId } : timer)); setNow(Date.now()) },
    pause: () => setTimer(pause(timer)),
    stop: () => finish(pause(timer), false),
    skip: () => finish(pause(timer), timer.mode !== 'focus'),
    reset: () => setTimer(newTimer(s, timer.taskId)),
    setTask: (id) => setTimer({ ...timer, taskId: id }),
    setLength: (min) => {
      const m = Math.max(1, Math.min(240, Math.round(min)))
      const k = timer.mode === 'focus' ? 'focusMin' : timer.mode === 'short' ? 'shortBreakMin' : 'longBreakMin'
      update((d) => { d.settings[k] = m })
      setTimer({ ...pause(timer), running: false, endsAt: undefined, leftMs: m * 60_000, ranMs: 0, startedAt: undefined })
    },
  }), [timer, now, s, setTimer, finish, update])

  return <FocusCtx.Provider value={api}>{children}</FocusCtx.Provider>
}
