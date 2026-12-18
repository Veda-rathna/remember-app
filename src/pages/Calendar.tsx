import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent, type ReactNode } from 'react'
import {
  buildEvents, fmtMin, hourRange, isTimed, isoWeek, KIND_COLOR, labelHour, labelTime, layoutDay, moveTask, parseQuickAdd, stepView, viewRange,
  type CalEvent, type CalKind, type CalView, type QuickAdd,
} from '../lib/calendar'
import { checkIn, countOn } from '../lib/habits'
import { addDays, nice, parse, today } from '../lib/dates'
import { completeTask, taskStatus, uid } from '../lib/engine'
import type { Habit, Task } from '../lib/types'
import { createPortal } from 'react-dom'
import { TIPS } from '../tips'
import { withDragPush } from '../lib/pushes'
import { offerAfterPush } from '../PushOffer'
import { IconText, Layer, LineIcon, Modal, Pill, useApp, useDialog, useExitAnimation, useMedia, touchOnly, type LineName, ask, appZoom } from '../ui'
import { MoreMenu } from '../popover'
import { TaskForm } from './Tasks'
import { visibleAreas } from '../lib/areas'
import { dropBlocker } from '../lib/blocking'
import './Calendar.css'

/* ---------- small helpers ---------- */
const WD_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const dow = (d: string) => { const [y, m, dd] = parse(d); return new Date(Date.UTC(y, m - 1, dd)).getUTCDay() }
const WD_LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const wdName = (d: string) => WD_SHORT[(dow(d) + 6) % 7]
const SNAP = 15
const snap = (n: number) => Math.round(n / SNAP) * SNAP
const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n))
const KIND_LABEL: Record<CalKind, string> = { task: 'Tasks', habit: 'Habits', subscription: 'Subscriptions', income: 'Income', maintenance: 'Servicing', warranty: 'Warranties', budget: 'Budgets', renewal: 'Renewals', goal: 'Goals', account: 'Accounts', backup: 'Backup' }

function useLocal<T>(key: string, init: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => { try { const raw = localStorage.getItem(key); return raw ? (JSON.parse(raw) as T) : init } catch { return init } })
  const set = useCallback((x: T) => { setV(x); try { localStorage.setItem(key, JSON.stringify(x)) } catch { /* ignore */ } }, [key])
  return [v, set]
}
function useNow() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => { const h = setInterval(() => setNow(new Date()), 30_000); return () => clearInterval(h) }, [])
  return now
}
/** Marks text that really overflows its box, so only that text fades (see .clip in Calendar.css). */
function markClips(root: HTMLElement | null) {
  root?.querySelectorAll<HTMLElement>('.ev.short b, .mv-line, .chip-ev span').forEach((n) => n.classList.toggle('clip', n.scrollWidth > n.clientWidth + 1))
}

function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    setSize({ w: el.clientWidth, h: el.clientHeight })
    return () => ro.disconnect()
  }, [])
  return [ref, size] as const
}
/** Width of `.app-main` in CSS px (the calendar's own area, independent of the app zoom). */
function useMainWidth() {
  const [w, setW] = useState(0)
  useLayoutEffect(() => {
    const el = document.querySelector<HTMLElement>('.app-main')
    if (!el) return
    const ro = new ResizeObserver(() => setW(el.clientWidth))
    ro.observe(el)
    setW(el.clientWidth)
    return () => ro.disconnect()
  }, [])
  return w
}
/** The synthetic "n habits" chip that stands for all of a day's habits in Week and Month. */
const isHabitGroup = (e: CalEvent) => e.key.startsWith('habits:')
/** Week and Month: habits once. A habit with the same title as a task that day is dropped, the rest become one all-day chip. */
function collapseHabits(src: Map<string, CalEvent[]>) {
  const out = new Map<string, CalEvent[]>()
  for (const [d, list] of src) {
    const titles = new Set(list.filter((e) => e.kind === 'task').map((e) => e.title.trim().toLowerCase()))
    const habits = list.filter((e) => e.kind === 'habit' && !titles.has(e.title.trim().toLowerCase()))
    const rest = list.filter((e) => e.kind !== 'habit')
    if (habits.length) rest.push({ key: 'habits:' + d, kind: 'habit', refId: '', date: d, title: `${habits.length} ${habits.length === 1 ? 'habit' : 'habits'}`, color: KIND_COLOR.habit,
      status: 'ok', recurring: false, done: habits.every((h) => h.done), detail: habits.map((h) => h.title).join(', ') })
    if (rest.length) out.set(d, rest)
  }
  return out
}
/** Day, 3 days and List: a habit with the same title as a task that day shows once (the task). */
function dropTwinHabits(src: Map<string, CalEvent[]>) {
  const out = new Map<string, CalEvent[]>()
  for (const [d, list] of src) {
    const titles = new Set(list.filter((e) => e.kind === 'task').map((e) => e.title.trim().toLowerCase()))
    out.set(d, titles.size ? list.filter((e) => e.kind !== 'habit' || !titles.has(e.title.trim().toLowerCase())) : list)
  }
  return out
}
/** "7a", "6:30p": the short time in front of a month chip. */
const shortTime = (n: number) => labelTime(n).replace(':00', '').replace(/\s?([AP])M$/i, (_, x: string) => x.toLowerCase())
/** "30 min", "1 h", "1 h 30" */
const lengthLabel = (min: number) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ' ' + (min % 60) : ''}`)
const useWide = (px: number) => {
  const q = `(min-width: ${px}px)`
  const [m, setM] = useState(() => typeof window !== 'undefined' && window.matchMedia(q).matches)
  useEffect(() => { const mq = window.matchMedia(q); const h = () => setM(mq.matches); mq.addEventListener('change', h); return () => mq.removeEventListener('change', h) }, [q])
  return m
}

function title(view: CalView, cursor: string, days: string[], short = false) {
  const [y, m] = parse(cursor)
  const thisYear = y === new Date().getFullYear()
  const mon = (d: string) => MONTHS[parse(d)[1] - 1].slice(0, 3)
  if (view === 'year') return String(y)
  // phones get short titles that read in full at 320px: "Dec", "Fri 18", "14–20 Dec"
  if (view === 'month') return short ? `${MONTHS[m - 1].slice(0, 3)}${thisYear ? '' : ' ' + y}` : `${MONTHS[m - 1]} ${y}`
  if (view === 'day') return short ? `${wdName(cursor)} ${Number(cursor.slice(8))}` : `${wdName(cursor)}, ${nice(cursor, true)}`
  if (view === 'agenda') return short ? `${Number(cursor.slice(8))} ${mon(cursor)}` : `From ${nice(cursor)}`
  const a = days[0], b = days[days.length - 1]
  if (!a || !b) return ''
  if (short) return a.slice(0, 7) === b.slice(0, 7) ? `${Number(a.slice(8))}–${Number(b.slice(8))} ${mon(b)}` : `${Number(a.slice(8))} ${mon(a)}–${Number(b.slice(8))} ${mon(b)}`
  return a.slice(0, 7) === b.slice(0, 7) ? `${Number(a.slice(8))}–${nice(b, true)}` : `${nice(a)} – ${nice(b, true)}`
}

interface Drag {
  mode: 'move' | 'resize' | 'create' | 'chip'
  taskId?: string
  /** set when a timed habit is dragged: only its time and length change */
  habitId?: string
  fromDate?: string
  dur: number
  /** minutes between the pointer and the block's start when the drag began */
  grab: number
  origin: { x: number; y: number }
  x: number
  y: number
  moved: boolean
  label: string
  color: string
  anchorMin?: number
  colDate?: string
  target?: { date: string; min?: number }
  timed: boolean
  /** touch: true until the finger has been held still long enough; moving before that is a scroll, not a drag */
  pending?: boolean
  touch?: boolean
}

/** a touch must be held this long before it can drag an event or a task */
const HOLD_MS = 380
/** the last time anything on the page scrolled; a tap that only stops a scroll must not create an event */
let lastScrollAt = 0
if (typeof document !== 'undefined') document.addEventListener('scroll', () => { lastScrollAt = Date.now() }, { capture: true, passive: true })

/* =====================================================================
   Page
   ===================================================================== */
export default function CalendarPage() {
  const { state, update, toast, go } = useApp()
  const now = useNow()
  const ref = today(now)
  const nowMin = now.getHours() * 60 + now.getMinutes()
  const mainW = useMainWidth()
  const wide1500 = useWide(1500)
  // the calendar's own left rail (mini month, tasks to plan, workload) whenever the calendar area is 1400px or wider
  const wide = mainW ? mainW >= 1400 : wide1500
  const phone = !useWide(700)
  // tablets: the event search lives inside the filter menu, so only one magnifier shows in the header
  const foldSearch = !phone && !useWide(900)
  const [popOpen, setPopOpen] = useState(false)
  const coarse = useMedia('(pointer: coarse)')
  const desk1200 = useWide(1200)
  const compactMonth = phone || (coarse && !desk1200)
  // year view: phones, tablets and touch screens get one button per month card, in a list that scrolls
  const touchYear = phone || coarse || !useWide(1100)

  const [view, setView] = useLocal<CalView>('remember.cal.view', phone ? 'day' : 'week')
  const [cursor, setCursor] = useState(ref)
  const [full, setFull] = useLocal('remember.cal.full', false)
  const [hidden, setHidden] = useLocal<string[]>('remember.cal.hidden', [])
  const [showDone, setShowDone] = useLocal('remember.cal.done', false)
  const [query, setQuery] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [drawer, setDrawer] = useState(false)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [quickOpen, setQuickOpen] = useState(false)
  const [form, setForm] = useState<null | { task?: Task; preset?: Partial<Task> }>(null)
  const [detail, setDetail] = useState<CalEvent | null>(null)
  const [selDay, setSelDay] = useState(ref)
  const [drag, setDrag] = useState<Drag | null>(null)
  const dragRef = useRef<Drag | null>(null)
  const holdTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const grid = useRef<{ lo: number; ppm: number } | null>(null)

  const range = useMemo(() => viewRange(view, cursor), [view, cursor])
  const allEvents = useMemo(() => buildEvents(state, range.from, range.to, ref, { showDone }), [state, range.from, range.to, ref, showDone])
  const areaOf = useMemo(() => { const m = new Map<string, string>(); for (const t of state.tasks) if (t.areaId) m.set('task:' + t.id, t.areaId); for (const h of state.habits) if (h.areaId) m.set('habit:' + h.id, h.areaId); return m }, [state.tasks, state.habits])
  const visible = useCallback((e: CalEvent) => {
    const a = areaOf.get(e.kind + ':' + e.refId)
    if (a && hidden.includes('area:' + a)) return false
    return !(e.categoryId ? hidden.includes('cat:' + e.categoryId) : hidden.includes('kind:' + e.kind))
  }, [hidden, areaOf])
  const events = useMemo(() => allEvents.filter(visible), [allEvents, visible])
  const byDayAll = useMemo(() => { const m = new Map<string, CalEvent[]>(); for (const e of events) m.set(e.date, [...(m.get(e.date) ?? []), e]); return m }, [events])
  const byDay = useMemo(() => (view === 'week' || view === 'month' ? collapseHabits(byDayAll) : dropTwinHabits(byDayAll)), [byDayAll, view])

  /* ---------- actions ---------- */
  const setTask = (id: string, fn: (t: Task) => Task, msg: string) => {
    const before = state.tasks.find((t) => t.id === id)
    if (!before) return
    update((d) => { const i = d.tasks.findIndex((t) => t.id === id); if (i >= 0) d.tasks[i] = fn(d.tasks[i]) })
    toast(msg, () => update((d) => { const i = d.tasks.findIndex((t) => t.id === id); if (i >= 0) d.tasks[i] = before }))
    const after = fn(before); if (after.pushes !== before.pushes) offerAfterPush(after, { update, go, toast })
  }
  const setHabit = (id: string, p: { time?: string; durationMin?: number }, msg: string) => {
    const before = state.habits.find((h) => h.id === id)
    if (!before) return
    update((d) => { const h = d.habits.find((x) => x.id === id); if (h) Object.assign(h, p) })
    toast(msg, () => update((d) => { const i = d.habits.findIndex((x) => x.id === id); if (i >= 0) d.habits[i] = before }))
  }
  const dropOn = (dr: Drag) => {
    const tgt = dr.target
    if (tgt && dr.habitId) {
      if (dr.mode === 'resize') setHabit(dr.habitId, { durationMin: dr.dur }, `Now ${dr.dur} min long`)
      else if (tgt.min !== undefined && tgt.min !== dr.anchorMin) setHabit(dr.habitId, { time: fmtMin(tgt.min) }, `Habit moved to ${labelTime(tgt.min)} on every day it is planned`)
      return
    }
    if (!tgt || !dr.taskId) return
    const t = state.tasks.find((x) => x.id === dr.taskId)
    if (!t) return
    if (dr.mode === 'resize') { setTask(t.id, (x) => ({ ...x, durationMin: dr.dur }), `Now ${dr.dur} min long`); return }
    const from = dr.fromDate ?? t.dueDate ?? tgt.date
    if (from === tgt.date && (tgt.min === undefined || (t.dueTime && tgt.min === parseInt(t.dueTime) * 60 + Number(t.dueTime.slice(3))))) return
    setTask(t.id, (x) => withDragPush(x, moveTask(x, from, tgt.date, tgt.min)), `Moved to ${nice(tgt.date)}${tgt.min !== undefined ? ', ' + labelTime(tgt.min) : ''}${t.recurrence ? ' (whole series)' : ''}`)
  }
  const openNew = (preset: Partial<Task>) => setForm({ preset })
  const complete = (e: CalEvent) => setTask(e.refId, (t) => completeTask(t, ref), 'Marked done')
  const tapHabit = (e: CalEvent, step = 1) => update((d) => { const i = d.habits.findIndex((h) => h.id === e.refId); if (i >= 0) d.habits[i] = checkIn(d.habits[i], e.date, step) })

  /* ---------- pointer drag controller ---------- */
  const targetAt = (x: number, y: number, dr: Drag): Drag['target'] => {
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-date]')
    if (!el) return undefined
    const date = el.dataset.date!
    if (el.dataset.tg && grid.current) {
      const r = el.getBoundingClientRect()
      const raw = grid.current.lo * 60 + (y - r.top) / (grid.current.ppm * appZoom()) - dr.grab
      return { date, min: clamp(snap(raw), 0, 24 * 60 - SNAP) }
    }
    return { date, min: dr.timed && dr.mode !== 'chip' ? undefined : undefined }
  }
  useEffect(() => {
    if (!drag) return
    const move = (e: PointerEvent) => {
      const dr = dragRef.current
      if (!dr) return
      const dist = Math.hypot(e.clientX - dr.origin.x, e.clientY - dr.origin.y)
      // touch: a finger that moves before the hold time (or any move while creating) is scrolling the page
      if (dr.touch && (dr.pending || dr.mode === 'create') && dist > 8) { cancel(); return }
      if (dr.pending) return
      const moved = dr.moved || dist > 6
      const next: Drag = { ...dr, x: e.clientX, y: e.clientY, moved }
      if (dr.mode === 'resize' && grid.current && dr.colDate) {
        const col = document.querySelector<HTMLElement>(`.tg-col[data-date="${dr.colDate}"]`)
        if (col) {
          const r = col.getBoundingClientRect()
          const end = snap(grid.current.lo * 60 + (e.clientY - r.top) / (grid.current.ppm * appZoom()))
          next.dur = clamp(end - dr.anchorMin!, SNAP, 24 * 60 - dr.anchorMin!)
          next.target = { date: dr.colDate, min: dr.anchorMin }
        }
      } else if (dr.mode === 'create' && grid.current && dr.colDate) {
        const col = document.querySelector<HTMLElement>(`.tg-col[data-date="${dr.colDate}"]`)
        if (col) {
          const r = col.getBoundingClientRect()
          const m = clamp(snap(grid.current.lo * 60 + (e.clientY - r.top) / (grid.current.ppm * appZoom())), 0, 24 * 60)
          const a = Math.min(m, dr.anchorMin!), b = Math.max(m, dr.anchorMin!)
          next.target = { date: dr.colDate, min: a }
          next.dur = Math.max(SNAP, b - a)
        }
      } else if (moved) next.target = targetAt(e.clientX, e.clientY, dr)
      dragRef.current = next
      setDrag(next)
    }
    const cancel = () => {
      clearTimeout(holdTimer.current)
      dragRef.current = null
      setDrag(null)
    }
    const up = () => {
      const dr = dragRef.current
      clearTimeout(holdTimer.current)
      dragRef.current = null
      setDrag(null)
      if (!dr) return
      if (dr.mode === 'create') {
        // a tap that only stopped a scroll, or a drag on a touch screen, never creates an event
        if (dr.touch && (dr.moved || Date.now() - lastScrollAt < 350)) return
        if (!dr.touch && !dr.moved && Date.now() - lastScrollAt < 150) return
        const start = dr.moved ? dr.target?.min ?? dr.anchorMin! : Math.floor(dr.anchorMin! / 30) * 30
        openNew({ dueDate: dr.colDate, dueTime: fmtMin(start), durationMin: dr.moved ? dr.dur : 60 })
        return
      }
      if (!dr.moved) return
      dropOn(dr)
    }
    // once a touch drag has really started, stop the page from scrolling under the finger
    const block = (e: TouchEvent) => { const dr = dragRef.current; if (dr && !dr.pending && dr.mode !== 'create' && e.cancelable) e.preventDefault() }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    // the browser took the touch over (a scroll or a swipe): drop the gesture, never create or move anything
    window.addEventListener('pointercancel', cancel)
    window.addEventListener('touchmove', block, { passive: false })
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', cancel); window.removeEventListener('touchmove', block) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!drag])

  const begin = (e: RPointerEvent, d: Omit<Drag, 'origin' | 'x' | 'y' | 'moved'>) => {
    if (e.button !== 0) return
    const touch = e.pointerType === 'touch' || e.pointerType === 'pen'
    const pending = touch && d.mode !== 'create'
    const dr: Drag = { ...d, origin: { x: e.clientX, y: e.clientY }, x: e.clientX, y: e.clientY, moved: false, touch, pending }
    dragRef.current = dr
    setDrag(dr)
    clearTimeout(holdTimer.current)
    if (pending) holdTimer.current = setTimeout(() => {
      const cur = dragRef.current
      if (cur !== dr) return
      const armed = { ...cur, pending: false }
      dragRef.current = armed
      setDrag(armed)
      navigator.vibrate?.(10)
    }, HOLD_MS)
  }
  const startEventDrag = (e: RPointerEvent, ev: CalEvent, resize = false) => {
    e.stopPropagation()
    if (!movable(ev)) return
    const t = ev.kind === 'task' ? state.tasks.find((x) => x.id === ev.refId) : undefined
    const hb = ev.kind === 'habit' ? state.habits.find((x) => x.id === ev.refId) : undefined
    if (!t && !hb) return
    // habits keep their weekly pattern, so they only move in time on a time grid
    if (hb && !(e.currentTarget as HTMLElement).closest('.tg-col')) return
    let grab = 0
    if (isTimed(ev) && grid.current && !resize) {
      const col = (e.currentTarget as HTMLElement).closest<HTMLElement>('.tg-col')
      if (col) grab = clamp(grid.current.lo * 60 + (e.clientY - col.getBoundingClientRect().top) / (grid.current.ppm * appZoom()) - ev.start!, 0, ev.end! - ev.start!)
    }
    begin(e, { mode: resize ? 'resize' : 'move', taskId: t?.id, habitId: hb?.id, fromDate: ev.date, dur: (ev.end ?? 0) - (ev.start ?? 0) || 60, grab: snap(grab), label: ev.title, color: ev.color,
      anchorMin: ev.start, colDate: ev.date, timed: isTimed(ev) })
  }
  const startChipDrag = (e: RPointerEvent, t: Task, fromDate?: string) => {
    e.stopPropagation()
    const color = state.categories.find((c) => c.id === t.categoryId)?.color ?? KIND_COLOR.task
    begin(e, { mode: 'chip', taskId: t.id, fromDate, dur: t.durationMin ?? 60, grab: 0, label: t.title, color, timed: !!t.dueTime })
  }
  const startCreate = (e: RPointerEvent, date: string) => {
    if (!grid.current || (e.target as HTMLElement).closest('[data-ev]')) return
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const m = clamp(Math.floor((grid.current.lo * 60 + (e.clientY - r.top) / (grid.current.ppm * appZoom())) / SNAP) * SNAP, 0, 24 * 60 - SNAP)
    begin(e, { mode: 'create', dur: SNAP, grab: 0, label: 'New', color: KIND_COLOR.task, anchorMin: m, colDate: date, target: { date, min: m }, timed: true })
  }

  /* ---------- keyboard ---------- */
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName
      if (e.metaKey || e.ctrlKey || e.altKey || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target as HTMLElement)?.closest?.('[role=combobox], .fld-pop') || document.querySelector('.backdrop:not(.leaving), .fld-pop:not(.leaving)')) return
      const map: Record<string, CalView> = { d: 'day', x: '3day', w: 'week', m: 'month', y: 'year', a: 'agenda' }
      if (map[e.key]) setView(map[e.key])
      else if (e.key === 't') setCursor(ref)
      else if (e.key === 'ArrowLeft' || e.key === 'j') setCursor(stepView(view, cursor, -1))
      else if (e.key === 'ArrowRight' || e.key === 'k') setCursor(stepView(view, cursor, 1))
      else if (e.key === 'n') { e.preventDefault(); setQuickOpen(true) }
      else if (e.key === '/') { e.preventDefault(); if (foldSearch) setPopOpen(true); else setSearchOpen(true); setTimeout(() => document.querySelector<HTMLInputElement>('.cal-search')?.focus(), 0) }
      else return
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [view, cursor, ref, phone, setView, foldSearch])

  const pickDay = (d: string) => { setCursor(d); setSelDay(d); setView('day') }
  const openEv = (e: CalEvent) => (isHabitGroup(e) ? pickDay(e.date) : setDetail(e))
  const views: [CalView, string][] = [['day', 'Day'], ['3day', '3 days'], ['week', 'Week'], ['month', 'Month'], ['year', 'Year'], ['agenda', 'List']]

  // Today: jump to the current day, and bring today's list (month day list, week list or List view) into sight
  const goToday = () => {
    setCursor(ref); setSelDay(ref)
    setTimeout(() => {
      const el = document.querySelector<HTMLElement>('.calx .mv-day, .calx .pw-list, .calx .ag-day h3.today')
      el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    }, 60)
  }
  const todayBtn = <button className="btn ghost sm calx-today" onClick={goToday}>Today</button>
  const openSearch = () => { setSearchOpen(true); setTimeout(() => document.querySelector<HTMLInputElement>('.cal-search')?.focus(), 0) }
  const panelBtn = <button className="btn ghost sm icon-only" aria-label="Tasks and calendars" title="Tasks and calendars" onClick={() => setDrawer(true)}><LineIcon name="panel" size={18} /></button>
  const closeSearch = () => { setQuery(''); setSearchOpen(false) }
  const search = searchOpen || query ? (
    <label className="cal-search-wrap"><LineIcon name="search" size={16} /><input className="cal-search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search events" aria-label="Search events"
      onKeyDown={(e) => { if (e.key === 'Escape') closeSearch() }} onBlur={() => { if (!query.trim()) setSearchOpen(false) }} autoFocus />
      <button className="icon-btn" aria-label="Close search" onMouseDown={(e) => e.preventDefault()} onClick={closeSearch}><LineIcon name="close" size={16} /></button></label>
  ) : <button className="btn ghost sm icon-only" aria-label="Search events" title="Search events (/)" onClick={() => setSearchOpen(true)}><LineIcon name="search" size={18} /></button>
  const popSearch = (
    <label className="cal-search-wrap calpop-search"><LineIcon name="search" size={16} /><input className="cal-search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search events" aria-label="Search events"
      onKeyDown={(e) => { if (e.key === 'Escape' && query) { e.stopPropagation(); setQuery('') } }} />
      {query && <button className="icon-btn" aria-label="Clear search" onClick={() => setQuery('')}><LineIcon name="close" size={16} /></button>}</label>
  )
  const viewTabs = (
    <div className="calx-views" role="tablist" aria-label="Calendar view">
      {views.map(([v, l]) => <button key={v} role="tab" aria-selected={view === v} className={view === v ? 'seg on' : 'seg'} onClick={() => { setView(v); setQuery('') }}>{l}</button>)}
    </div>
  )
  const filters = <CalFilters hidden={hidden} setHidden={setHidden} showDone={showDone} setShowDone={setShowDone} />
  const side = (
    <Sidebar cursor={cursor} refDate={ref} range={range} onPick={(d) => { setCursor(d); setSelDay(d); setDrawer(false) }}
      onChipDown={startChipDrag} onOpenTask={(t) => setForm({ task: t })} dropDate={drag?.moved ? drag.target?.date : undefined} />
  )

  let body: ReactNode
  if (query.trim()) body = <SearchResults query={query} refDate={ref} visible={visible} onOpen={openEv} />
  else if (view === 'month') body = <MonthView days={range.days} cursor={cursor} refDate={ref} byDay={byDay} phone={phone} compact={compactMonth} selDay={selDay} setSelDay={setSelDay}
    calW={mainW} onPickDay={pickDay} onOpen={openEv} onNew={(d) => openNew({ dueDate: d })} onChipDown={(e, ev) => startEventDrag(e, ev)} dropDate={drag?.moved ? drag.target?.date : undefined} />
  else if (view === 'year') body = <YearView year={cursor.slice(0, 4)} refDate={ref} visible={visible} onPickDay={pickDay} phone={touchYear} />
  else if (view === 'agenda') body = <Agenda days={range.days} byDay={byDay} refDate={ref} onOpen={openEv} onMore={() => setCursor(addDays(cursor, 30))} />
  else if (phone && view === 'week') body = <PhoneWeek days={range.days} byDay={byDay} refDate={ref} selDay={selDay} setSelDay={setSelDay} onPickDay={pickDay} onOpen={openEv} onNew={(d) => openNew({ dueDate: d })} />
  else body = <TimeGrid phone={phone} days={range.days} byDay={byDay} refDate={ref} nowMin={nowMin} full={full} setFull={setFull} grid={grid} drag={drag}
    onPickDay={pickDay} onOpen={openEv} onEventDown={startEventDrag} onCreateDown={startCreate} onAllDayDown={(e, ev) => startEventDrag(e, ev)} />

  return (
    <div className={`calx ${drag?.moved ? 'dragging' : ''}`}>
      {phone && <h1 className="sr-only">Calendar</h1>}
      {wide && <aside className="calx-side">{side}</aside>}
      <section className="calx-main">
        <div className={`calx-bar ${phone ? 'calx-bar-phone' : ''}`}>
          {!(phone && searchOpen) && <>
            <div className="calx-nav">
              <button className="btn ghost sm icon-only" aria-label="Previous" onClick={() => setCursor(stepView(view, cursor, -1))}><LineIcon name="chevLeft" size={18} /></button>
              {!phone && todayBtn}
              <button className="btn ghost sm icon-only" aria-label="Next" onClick={() => setCursor(stepView(view, cursor, 1))}><LineIcon name="chevRight" size={18} /></button>
            </div>
            <h2 className="calx-title">{query.trim() ? 'Search' : phone
              ? <button type="button" className="calx-title-btn" title="Go to today" onClick={goToday}>{title(view, cursor, range.days, phone)}</button>
              : title(view, cursor, range.days, phone)}{view === 'week' && !query.trim() && <small>W{isoWeek(range.from)}</small>}</h2>
            {!phone && <span className="spacer" />}
          </>}
          {!phone && viewTabs}
          {(phone ? searchOpen : !foldSearch) && search}
          {!phone && <Popover label={foldSearch ? 'Search and show or hide calendars' : 'Show or hide calendars'} icon="filter" badge={hidden.length + (showDone ? 1 : 0) + (foldSearch && query.trim() ? 1 : 0)}
            open={popOpen} setOpen={setPopOpen}>{foldSearch && popSearch}<b className="calpop-title">Calendars</b>{filters}</Popover>}
          {!phone && !wide && panelBtn}
          {phone && !searchOpen && todayBtn}
          {phone && !searchOpen && <MoreMenu label="More calendar options" className="calx-more" items={[
            { label: 'Search events', icon: 'search', onClick: openSearch },
            { label: 'Tasks and calendars', icon: 'panel', onClick: () => setDrawer(true) },
            { label: 'Show or hide calendars', icon: 'filter', onClick: () => { setDrawer(true); setFiltersOpen(true) } },
          ]} />}
          <button className={`btn primary sm calx-new ${phone ? 'icon-only' : ''}`} aria-label="New event" title="New event (n)" onClick={() => setQuickOpen(true)}><LineIcon name="plus" size={18} />{!phone && <span>New</span>}</button>
        </div>
        {phone && <div className="calx-row2">{viewTabs}</div>}
        {events.length === 0 && !query.trim() && (
          <p className="calx-note"><span><b>{TIPS.calendar.title}.</b> {TIPS.calendar.text} <span className="muted">For example: {TIPS.calendar.example}.</span></span><button className="btn ghost sm" onClick={() => setQuickOpen(true)}>{TIPS.calendar.actionLabel}</button></p>
        )}
        <div className="calx-body">{body}</div>
      </section>

      {drag?.moved && (drag.mode === 'chip' || drag.target?.min === undefined || !drag.timed) && drag.mode !== 'resize' && drag.mode !== 'create' && (
        <div className="drag-ghost" style={{ left: drag.x / appZoom() + 12, top: drag.y / appZoom() + 8, ['--c' as string]: drag.color } as CSSProperties}>
          {drag.label}{drag.target && <small>{nice(drag.target.date)}{drag.target.min !== undefined ? ` · ${labelTime(drag.target.min)}` : ''}</small>}
        </div>
      )}
      {drawer && createPortal(
        <Sheet label="Tasks and calendars" className="sheet calx-drawer" onClose={() => { setDrawer(false); setFiltersOpen(false) }}>
          <div className="drawer-head"><h2>Tasks & calendars</h2><button className="icon-btn" aria-label="Close" onClick={() => { setDrawer(false); setFiltersOpen(false) }}><LineIcon name="close" size={20} /></button></div>
          {side}
          {(phone || !wide) && <details className="cals" open={filtersOpen} onToggle={(e) => setFiltersOpen((e.currentTarget as HTMLDetailsElement).open)}><summary>Calendars</summary>{filters}</details>}
        </Sheet>, document.body
      )}
      {quickOpen && createPortal(
        <Sheet label="New event" className="sheet qa-sheet" focusFirst onClose={() => setQuickOpen(false)}>
          <div className="modal-head"><h2>New event</h2><button className="icon-btn" aria-label="Close" onClick={() => setQuickOpen(false)}><LineIcon name="close" size={20} /></button></div>
          <div className="modal-body">
            <QuickAddInput autoFocus={!touchOnly()} onAdd={() => setQuickOpen(false)} onMore={(q) => { setQuickOpen(false); openNew(q) }} />
          </div>
          <div className="modal-foot qa-foot">
            <button className="btn ghost lg" onClick={() => { setQuickOpen(false); openNew({ dueDate: view === 'day' ? cursor : ref }) }}>Full form</button>
            <button className="btn ghost lg" onClick={() => { setQuickOpen(false); window.dispatchEvent(new CustomEvent('remember:add', { detail: 'menu' })) }}>Expense, bill or asset</button>
          </div>
        </Sheet>, document.body
      )}
      {detail && createPortal(<EventDetail ev={detail} refDate={ref} onClose={() => setDetail(null)} onDone={() => { complete(detail); setDetail(null) }}
        onEdit={(t) => { setDetail(null); setForm({ task: t }) }} onHabit={(step) => tapHabit(detail, step)}
        onGo={() => { const k = detail.kind; setDetail(null); if (k === 'habit') go('track', detail.refId); else go(k === 'subscription' || k === 'income' ? 'money' : 'assets', k === 'renewal' ? detail.refId : undefined) }} />, document.body)}
      {form && createPortal(<TaskForm task={form.task} preset={form.preset} onClose={() => setForm(null)} />, document.body)}
    </div>
  )
}

/* =====================================================================
   Time grid: Day, 3 Days, Week
   ===================================================================== */
function TimeGrid({ phone = false, days, byDay, refDate, nowMin, full, setFull, grid, drag, onPickDay, onOpen, onEventDown, onCreateDown, onAllDayDown }: {
  phone?: boolean; days: string[]; byDay: Map<string, CalEvent[]>; refDate: string; nowMin: number; full: boolean; setFull: (v: boolean) => void
  grid: React.MutableRefObject<{ lo: number; ppm: number } | null>; drag: Drag | null
  onPickDay: (d: string) => void; onOpen: (e: CalEvent) => void
  onEventDown: (e: RPointerEvent, ev: CalEvent, resize?: boolean) => void; onCreateDown: (e: RPointerEvent, d: string) => void; onAllDayDown: (e: RPointerEvent, ev: CalEvent) => void
}) {
  const [scrollRef, size] = useSize<HTMLDivElement>()
  const rootRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => markClips(rootRef.current))
  const coarse = useMedia('(pointer: coarse)')
  const dayEvents = days.flatMap((d) => byDay.get(d) ?? [])
  const [lo, hi] = hourRange(dayEvents, full)
  // touch screens: an hour is at least 82px, so a 30-minute event is a 40px tap target (the grid scrolls inside itself)
  // mouse screens: an hour is at least 48px, so a 15-minute event still reads as a block (the grid scrolls inside itself)
  const minPpm = full ? 40 / 60 : coarse ? 82 / 60 : 48 / 60
  const ppm = Math.max(minPpm, size.h ? (size.h - 2) / ((hi - lo) * 60) : minPpm)
  const totalH = (hi - lo) * 60 * ppm
  grid.current = { lo, ppm }
  // on open and when the days change: the first event of the visible days (or now, if earlier) sits near the top
  const dayKey = days.join(',')
  const scrolledFor = useRef('')
  useEffect(() => {
    const el = scrollRef.current
    if (!el || !size.h) return
    const key = `${dayKey}|${full}|${Math.round(ppm * 1000)}`
    if (scrolledFor.current === key) return
    scrolledFor.current = key
    const starts = dayEvents.filter(isTimed).map((e) => e.start!)
    const first = starts.length ? Math.min(...starts) : 8 * 60
    const at = days.includes(refDate) ? Math.min(first, nowMin) : first
    el.scrollTop = Math.max(0, (Math.max(lo * 60, at - 30) - lo * 60) * ppm)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dayKey, full, size.h, ppm])
  const allDay = (d: string) => (byDay.get(d) ?? []).filter((e) => !isTimed(e))
  const maxAD = Math.max(0, ...days.map((d) => allDay(d).length))
  // overlapping events side by side only while each block keeps about 90px (at most three); the rest show as "+n" inside a block
  const colW = size.w ? (size.w - (phone ? 40 : 52)) / days.length : 200
  const cap = clamp(Math.floor(colW / 90), 1, 3)
  const week = days.length > 3
  const minH = Math.min(coarse || phone ? 40 : 22, Math.max(12, 60 * ppm - 2))
  const sparse = 60 * ppm < 26
  const tight = colW < 140
  const adRows = tight && days.length > 3 ? 1 : Math.min(maxAD, phone || tight || days.length > 3 ? 2 : 3)
  const showNow = days.includes(refDate) && nowMin >= lo * 60 && nowMin <= hi * 60
  const style = { ['--cols' as string]: days.length, ['--ph' as string]: `${60 * ppm}px` } as CSSProperties

  return (
    <div ref={rootRef} className={`tg ${phone ? 'tg-phone' : ''} ${week ? 'tg-week' : ''} ${days.length === 1 ? 'tg-single' : ''} ${size.w && size.w / days.length < 70 ? 'tg-narrow' : ''} ${size.w && tight ? 'tg-tight' : ''} ${size.w && colW < 90 ? 'tg-slim' : ''}`} style={style}>
      <div className="tg-head">
        <div className="tg-gutter"><button className="tg-full" onClick={() => setFull(!full)} title={full ? 'Fit the day to the screen' : 'Show all 24 hours'}>{full ? 'Fit' : '24h'}</button></div>
        {days.map((d) => (
          <button key={d} className={`tg-day ${d === refDate ? 'today' : ''} ${dow(d) % 6 === 0 ? 'wkend' : ''}`} onClick={() => onPickDay(d)} aria-label={`Open ${wdName(d)} ${nice(d)}`}>
            <span>{days.length === 1 ? WD_LONG[(dow(d) + 6) % 7] : wdName(d)}</span><b>{Number(d.slice(8))}</b>
          </button>
        ))}
      </div>
      {maxAD > 0 && (
        <div className="tg-allday">
          <div className="tg-gutter"><span>All day</span></div>
          {days.map((d) => {
            const list = allDay(d)
            const extra = list.length - adRows
            const nShow = tight && days.length > 3 ? 1 : extra > 0 ? adRows - 1 : adRows
            const nMore = list.length - nShow
            return (
              <div key={d} className={`tg-adcell ${drag?.moved && drag.target?.date === d && drag.target.min === undefined ? 'drop' : ''}`} data-date={d}>
                {list.slice(0, nShow).map((ev) => <Chip key={ev.key} ev={ev} onOpen={onOpen} onDown={onAllDayDown} />)}
                {nMore > 0 && <button className="more-link" onClick={() => onPickDay(d)} aria-label={`${nMore} more all-day, open the day`}>+{nMore}{colW < 80 ? '' : ' more'}</button>}
              </div>
            )
          })}
        </div>
      )}
      <div className={`tg-scroll ${totalH > size.h + 2 ? 'scrolls' : ''}`} ref={scrollRef}>
        <div className="tg-body" style={{ height: totalH }}>
          <div className="tg-hours">
            {Array.from({ length: hi - lo }, (_, i) => lo + i).map((h) => <span key={h} style={{ top: (h - lo) * 60 * ppm }}>{h === lo || (sparse && (h - lo) % 2 === 1) || (showNow && Math.abs(h * 60 - nowMin) * ppm < 20) ? '' : labelHour(h)}</span>)}
            {showNow && <span className="tg-now" style={{ top: (nowMin - lo * 60) * ppm }}>{labelTime(nowMin).replace(/\s?[AP]M$/i, '')}</span>}
          </div>
          <div className="tg-cols">
            {days.map((d) => {
              const shown = placeDay(byDay.get(d) ?? [], cap)
              const isDropCol = drag?.moved && drag.target?.date === d && drag.target.min !== undefined && drag.mode !== 'chip' && drag.timed
              const chipDrop = drag?.moved && drag.mode === 'chip' && drag.target?.date === d && drag.target.min !== undefined
              const createHere = drag && drag.mode === 'create' && drag.colDate === d && drag.target
              return (
                <div key={d} className={`tg-col ${d === refDate ? 'today' : ''} ${dow(d) % 6 === 0 ? 'wkend' : ''}`} data-date={d} data-tg="1" onPointerDown={(e) => onCreateDown(e, d)}>
                  {shown.map(({ ev, col, cols, extra }) => {
                    const dragging = drag?.moved && (drag.taskId ?? drag.habitId) === ev.refId && (drag.fromDate === ev.date || !!drag.habitId)
                    const h = Math.max(minH, (ev.end! - ev.start!) * ppm - 2)
                    // narrow columns: a block under 56px gives the time line to the title, so "Team stand-up" wraps at the word
                    // instead of being cut (its place on the grid already shows the time)
                    // rough title lines at this block width (word wrap wastes some room, hence the 0.92)
                    const textW = Math.max(20, ((colW - 4) / cols - 2 - (tight ? 13 : 18)) * 0.92)
                    const needLines = Math.min(3, Math.ceil((ev.title.length * (colW < 90 ? 6.6 : 7.2)) / textW))
                    // the time line goes first when the title would otherwise be cut
                    const showTime = h >= 36 && !(tight && h < 56) && Math.floor((h - 23) / 16) >= needLines
                    // one row "Title 6:30 AM" only when the title fits on it, or the block is too low for two lines
                    const short = h < 36 && (needLines <= 1 || h < 30)
                    // title lines that fit: 16px each above the time line, or 15px each in a block without one
                    // narrow columns stop at two title lines; short blocks keep one line with an ellipsis
                    const maxL = colW < 110 ? 2 : 3
                    const snug = !short && !showTime && h >= 33 && h < 44 && needLines > 1
                    const lines = snug ? 2 : h < 44 ? 1 : showTime ? clamp(Math.floor((h - 23) / 16), 1, maxL) : clamp(Math.floor((h - 4) / 16), 1, maxL)
                    return (
                      <div key={ev.key} data-ev className={`ev ${ev.done ? 'done' : ''} ev-${ev.status} ${short ? 'short' : ''} ${h >= 64 ? 'tall' : ''} ${lines === 1 ? 'one' : ''} ${snug ? 'snug' : ''} ${!short && !showTime ? 'notime' : ''} ${extra ? 'has-n' : ''} ${dragging ? 'ghosted' : ''} ${movable(ev) ? 'movable' : ''}`}
                        style={{ top: (ev.start! - lo * 60) * ppm, height: h, minHeight: h, left: `calc(2px + ${col} * var(--lw) / ${cols})`, width: `calc(var(--lw) / ${cols} - 2px)`, ['--c' as string]: ev.color, ['--lc' as string]: lines } as CSSProperties}
                        onPointerDown={(e) => onEventDown(e, ev)} onClick={() => { if (drag?.moved) return; if (extra && days.length > 1) onPickDay(d); else onOpen(ev) }} role="button" tabIndex={0}
                        onKeyDown={(e) => e.key === 'Enter' && onOpen(ev)} aria-label={`${ev.title}, ${labelTime(ev.start!)}${extra ? `, and ${extra} more at this time` : ''}`}>
                        <div className="ev-row"><b>{ev.recurring && !week && <LineIcon name="repeat" size={11} />}{ev.title}</b>
                          {short && <span className="ev-t">{labelTime(ev.start!)}</span>}
</div>
                        {extra > 0 && <em className="ev-n" aria-hidden>+{extra}</em>}
                        {showTime && <span className="ev-time">{tight || h < 48 ? labelTime(ev.start!) : `${labelTime(ev.start!)} – ${labelTime(ev.end!)}`}</span>}
                        {movable(ev) && <i className="ev-resize" onPointerDown={(e) => onEventDown(e, ev, true)} aria-hidden />}
                      </div>
                    )
                  })}
                  {(isDropCol || chipDrop || createHere || (drag?.mode === 'resize' && drag.colDate === d)) && drag?.target && (
                    <div className="ev preview" style={{ top: (drag.target.min! - lo * 60) * ppm, height: Math.max(16, drag.dur * ppm - 2), ['--c' as string]: drag.color } as CSSProperties}>
                      <b>{drag.mode === 'create' ? 'New event' : drag.label}</b><span>{labelTime(drag.target.min!)} – {labelTime(drag.target.min! + drag.dur)}</span>
                    </div>
                  )}
                  {d === refDate && showNow && <div className="now-line" style={{ top: (nowMin - lo * 60) * ppm }} aria-hidden />}
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}

/**
 * Which timed events get a block in one day column. With cap 1 (narrow columns) the longest event of each overlap
 * takes the full width; with cap 2 or 3 at most that many sit side by side. Events that do not get a block are
 * counted on the block they overlap as "+n" (shown inside it, never as a separate button).
 */
function placeDay(list: CalEvent[], cap: number) {
  const shown: { ev: CalEvent; col: number; cols: number; extra: number }[] = []
  const overlaps = (a: CalEvent, b: CalEvent) => a.start! < b.end! && b.start! < a.end!
  if (cap === 1) {
    const timed = list.filter(isTimed).sort((a, b) => (b.end! - b.start!) - (a.end! - a.start!) || a.start! - b.start!)
    for (const ev of timed) {
      const host = shown.find((p) => overlaps(p.ev, ev))
      if (host) host.extra++
      else shown.push({ ev, col: 0, cols: 1, extra: 0 })
    }
    return shown
  }
  const placed = layoutDay(list)
  for (const p of placed) if (p.col < cap) shown.push({ ev: p.ev, col: p.col, cols: Math.min(p.cols, cap), extra: 0 })
  for (const { ev } of placed.filter((p) => p.col >= cap)) {
    // the right-most block it overlaps carries the count
    const hosts = shown.filter((p) => overlaps(p.ev, ev)).sort((a, b) => b.col - a.col || a.ev.start! - b.ev.start!)
    if (hosts[0]) hosts[0].extra++
  }
  return shown
}

/** Open tasks can be dragged anywhere; habits that are not done yet can change time and length. */
const movable = (ev: CalEvent) => (ev.kind === 'task' || ev.kind === 'habit') && !ev.done && !isHabitGroup(ev)

function Chip({ ev, onOpen, onDown, compact }: { ev: CalEvent; onOpen: (e: CalEvent) => void; onDown?: (e: RPointerEvent, ev: CalEvent) => void; compact?: boolean }) {
  return (
    <button data-ev className={`chip-ev ${ev.done ? 'done' : ''} ev-${ev.status} ${compact ? 'compact' : ''} ${isTimed(ev) ? 'timed' : 'allday'} ${movable(ev) ? 'movable' : ''}`} style={{ ['--c' as string]: ev.color } as CSSProperties}
      onPointerDown={onDown ? (e) => onDown(e, ev) : undefined} onClick={(e) => { e.stopPropagation(); onOpen(ev) }} title={ev.title}>
      {isTimed(ev) && <time>{compact ? shortTime(ev.start!) : labelTime(ev.start!).replace(':00', '')}</time>}<span>{ev.title}</span>
    </button>
  )
}

/* =====================================================================
   Month
   ===================================================================== */
function MonthView({ days, cursor, refDate, byDay, phone, compact, selDay, setSelDay, calW, onPickDay, onOpen, onNew, onChipDown, dropDate }: {
  calW: number; days: string[]; cursor: string; refDate: string; byDay: Map<string, CalEvent[]>; phone: boolean; compact: boolean; selDay: string; setSelDay: (d: string) => void
  onPickDay: (d: string) => void; onOpen: (e: CalEvent) => void; onNew: (d: string) => void; onChipDown: (e: RPointerEvent, ev: CalEvent) => void; dropDate?: string
}) {
  const [ref, size] = useSize<HTMLDivElement>()
  const rootRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => markClips(rootRef.current))
  const month = cursor.slice(0, 7)
  const rows = 6
  const cellH = size.h ? (size.h - 26) / rows : 90
  // fixed 24px slots (22px chip + 2px gap) under the day-number row: at most 3 chips, then "+n more" in the next
  // slot, and never more than fits, so nothing spills past the cell bottom.
  const SLOT = 24
  const slots = Math.max(0, Math.floor((cellH - 30) / SLOT))
  const fitFor = (n: number) => (n <= Math.min(cap, slots) ? n : Math.max(0, Math.min(cap, slots - 1)))
  // tablets: up to 2 text lines (17px) in a cell when there is room, phones: dots only
    const sel = byDay.get(selDay) ?? []
  // tablets: under 1100px the grid takes the full width; the day list sits below it only on tall screens,
  // otherwise tapping a day opens Day view
  const showList = compact && (phone || calW >= 1100 || window.innerHeight >= 900)
  const cellW = size.w / 7
  const narrow = cellW > 0 && cellW < 200
  // narrow cells show 2 chips, wide ones 3; one-off items first, then all-day, then by start time
  const cap = narrow ? 2 : 3
  const ordered = (list: CalEvent[]) => [...list].sort((a, b) => (Number(!!a.recurring) - Number(!!b.recurring))
    || (Number(isTimed(a)) - Number(isTimed(b))) || ((a.start ?? -1) - (b.start ?? -1)))
  const moreLabel = (n: number) => (cellW && cellW < 90 ? `+${n}` : `+${n} more`)
  return (
    <div ref={rootRef} className={`mv ${compact ? 'mv-compact' : ''} ${phone ? 'mv-phone' : ''} ${!compact && narrow ? 'mv-narrow' : ''} ${compact && !showList ? 'mv-nolist' : ''}`}>
      <div className="mv-grid" ref={ref}>
        <div className="mv-head">{WD_SHORT.map((d) => <span key={d}>{phone ? d[0] : d}</span>)}</div>
        {Array.from({ length: rows }, (_, r) => (
          <div className="mv-row" key={r}>
            {days.slice(r * 7, r * 7 + 7).map((d) => {
              const list = byDay.get(d) ?? []
              const cls = `mv-cell ${d.slice(0, 7) !== month ? 'out' : ''} ${d === refDate ? 'today' : ''} ${compact && d === selDay ? 'sel' : ''} ${dropDate === d ? 'drop' : ''} ${dow(d) % 6 === 0 ? 'wkend' : ''}`
              if (compact) {
                return (
                  <button key={d} type="button" data-date={d} className={cls} aria-pressed={d === selDay}
                    aria-label={`${nice(d, true)}, ${list.length ? `${list.length} ${list.length === 1 ? 'event' : 'events'}` : 'nothing planned'}`}
                    onClick={() => (!showList || d === selDay ? onPickDay(d) : setSelDay(d))}>
                    <span className="mv-num">{Number(d.slice(8))}</span>
                    <Dots list={list} />
                  </button>
                )
              }
              const show = fitFor(list.length)
              const shown = ordered(list).slice(0, show)
              return (
                <div key={d} data-date={d} className={cls} onDoubleClick={() => onNew(d)}>
                  <button className="mv-num" onClick={(e) => { e.stopPropagation(); onPickDay(d) }} aria-label={`Open ${nice(d, true)}`}>{Number(d.slice(8))}</button>
                  <div className="mv-list">
                    {shown.map((ev) => <Chip key={ev.key} ev={ev} onOpen={onOpen} onDown={onChipDown} compact />)}
                    {list.length > show && <button className="more-link" onClick={(e) => { e.stopPropagation(); onPickDay(d) }}>{moreLabel(list.length - show)}</button>}
                  </div>
                </div>
              )
            })}
          </div>
        ))}
      </div>
      {showList && (
        <div className="mv-day">
          <DayHead date={selDay} onPickDay={onPickDay} />
          {sel.length ? <ul className="ag-list">{sel.map((ev) => <AgendaRow key={ev.key} ev={ev} onOpen={onOpen} />)}</ul> : <EmptyDay date={selDay} onNew={onNew} />}
        </div>
      )}
    </div>
  )
}

/** Up to three small dots in the events' own colours (the day list below says how many). */
function Dots({ list }: { list: CalEvent[] }) {
  return (
    <span className="mv-dots" aria-hidden>
      {list.slice(0, 3).map((ev) => <span key={ev.key} className={`mv-dot ${ev.done ? 'done' : ''} ${ev.status === 'overdue' ? 'od' : ''}`} style={{ ['--c' as string]: ev.color } as CSSProperties} />)}
    </span>
  )
}

/** The chosen day's heading under a month or week strip: the date itself opens Day view. */
function DayHead({ date, onPickDay }: { date: string; onPickDay: (d: string) => void }) {
  return (
    <div className="mv-day-head">
      <h3><button type="button" className="mv-day-link" onClick={() => onPickDay(date)} aria-label={`${nice(date, true)}, open Day view`}>{nice(date, true)}<LineIcon name="chevRight" size={18} /></button></h3>
    </div>
  )
}
function EmptyDay({ date, onNew }: { date: string; onNew: (d: string) => void }) {
  return <p className="mv-empty muted">Nothing planned. <button type="button" className="linklike mv-empty-add" onClick={() => onNew(date)}>Plan something</button></p>
}

/* =====================================================================
   Week on phones: a 7-day strip on top, the chosen day's list below
   ===================================================================== */
function PhoneWeek({ days, byDay, refDate, selDay, setSelDay, onPickDay, onOpen, onNew }: {
  days: string[]; byDay: Map<string, CalEvent[]>; refDate: string; selDay: string; setSelDay: (d: string) => void
  onPickDay: (d: string) => void; onOpen: (e: CalEvent) => void; onNew: (d: string) => void
}) {
  const sel = days.includes(selDay) ? selDay : days.includes(refDate) ? refDate : days[0]
  const list = byDay.get(sel) ?? []
  return (
    <div className="pw">
      <div className="pw-strip" role="group" aria-label="Days of this week">
        {days.map((d) => {
          const n = byDay.get(d) ?? []
          return (
            <button key={d} type="button" className={`pw-day ${d === refDate ? 'today' : ''} ${d === sel ? 'sel' : ''} ${dow(d) % 6 === 0 ? 'wkend' : ''}`} aria-pressed={d === sel}
              aria-label={`${wdName(d)} ${nice(d, true)}, ${n.length ? `${n.length} ${n.length === 1 ? 'event' : 'events'}` : 'nothing planned'}`}
              onClick={() => (d === sel ? onPickDay(d) : setSelDay(d))}>
              <span className="pw-wd">{wdName(d)}</span>
              <b className="pw-num">{Number(d.slice(8))}</b>
              <Dots list={n} />
            </button>
          )
        })}
      </div>
      <div className="mv-day pw-list">
        <DayHead date={sel} onPickDay={onPickDay} />
        {list.length ? <ul className="ag-list">{list.map((ev) => <AgendaRow key={ev.key} ev={ev} onOpen={onOpen} />)}</ul> : <EmptyDay date={sel} onNew={onNew} />}
      </div>
    </div>
  )
}

/* =====================================================================
   Year
   ===================================================================== */
function YearView({ year, refDate, visible, onPickDay, phone = false }: { year: string; refDate: string; visible: (e: CalEvent) => boolean; onPickDay: (d: string) => void; phone?: boolean }) {
  const { state } = useApp()
  const counts = useMemo(() => {
    const m = new Map<string, number>()
    for (const e of buildEvents(state, `${year}-01-01`, `${year}-12-31`, refDate, { habits: false })) if (visible(e)) m.set(e.date, (m.get(e.date) ?? 0) + 1)
    return m
  }, [state, year, refDate, visible])
  const perMonth = useMemo(() => {
    const t = new Array<number>(12).fill(0)
    for (const [d, n] of counts) t[Number(d.slice(5, 7)) - 1] += n
    return t
  }, [counts])
  // touch layout: bring the current month into view on open (the list scrolls inside .yv)
  const yvRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const box = yvRef.current
    if (!phone || !box) return
    const cur = box.querySelector<HTMLElement>('.yv-month.cur')
    if (!cur) { box.scrollTop = 0; return }
    box.scrollTop += cur.getBoundingClientRect().top - box.getBoundingClientRect().top - 4
  }, [phone, year])
  return (
    <div className={`yv ${phone ? 'yv-touch' : ''}`} ref={yvRef}>
      {MONTHS.map((name, i) => {
        const first = `${year}-${String(i + 1).padStart(2, '0')}-01`
        const days = viewRange('month', first).days
        const n = perMonth[i]
        const count = <small className="yv-count">{n ? `${n} ${n === 1 ? 'event' : 'events'}` : ''}</small>
        const heads = ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, k) => <span key={k} className="yv-h">{d}</span>)
        const cls = (d: string, out: boolean, c: number) => `yv-d ${out ? 'out' : ''} ${d === refDate ? 'today' : ''} ${!out && c ? `heat${Math.min(3, c)}` : ''}`
        if (phone) {
          return (
            <button key={name} type="button" className={`yv-month ${refDate.slice(0, 7) === first.slice(0, 7) ? 'cur' : ''}`} onClick={() => onPickDay(first)} aria-label={`${name} ${year}, ${n} events`}>
              <span className="yv-name"><span>{name.slice(0, 3)}</span>{count}</span>
              <span className="yv-grid" aria-hidden>
                {heads}
                {days.map((d) => {
                  const out = d.slice(0, 7) !== first.slice(0, 7)
                  return <span key={d} className={cls(d, out, counts.get(d) ?? 0)}>{out ? '' : Number(d.slice(8))}</span>
                })}
              </span>
            </button>
          )
        }
        return (
          <div key={name} className="yv-month">
            <div className="yv-name"><button type="button" className="yv-name-btn" onClick={() => onPickDay(first)}>{name.slice(0, 3)}</button>{count}</div>
            <div className="yv-grid">
              {heads}
              {days.map((d) => {
                const c = counts.get(d) ?? 0
                const out = d.slice(0, 7) !== first.slice(0, 7)
                return <button key={d} className={cls(d, out, c)} onClick={() => !out && onPickDay(d)} tabIndex={out ? -1 : 0} aria-label={out ? undefined : `${nice(d, true)}, ${c} events`}>{out ? '' : Number(d.slice(8))}</button>
              })}
            </div>
          </div>
        )
      })}
    </div>
  )
}

/* =====================================================================
   Agenda + search
   ===================================================================== */
function AgendaRow({ ev, onOpen }: { ev: CalEvent; onOpen: (e: CalEvent) => void }) {
  return (
    <li>
      <button className={`ag-row ${ev.done ? 'done' : ''}`} style={{ ['--c' as string]: ev.color } as CSSProperties} onClick={() => onOpen(ev)}>
        <time>{isTimed(ev) ? labelTime(ev.start!) : 'All day'}{isTimed(ev) && ev.end! > ev.start! && <small>{lengthLabel(ev.end! - ev.start!)}</small>}</time>
        <span className="ag-main"><b>{ev.recurring && <LineIcon name="repeat" size={12} />}{ev.title}</b>{ev.detail && <small>{ev.detail}</small>}</span>
        {ev.status === 'overdue' && !ev.done && <Pill status={ev.status} />}
      </button>
    </li>
  )
}
function Agenda({ days, byDay, refDate, onOpen, onMore }: { days: string[]; byDay: Map<string, CalEvent[]>; refDate: string; onOpen: (e: CalEvent) => void; onMore: () => void }) {
  const with_ = days.filter((d) => byDay.get(d)?.length)
  return (
    <div className="ag">
      {with_.length === 0 && <p className="muted">Nothing in the next 30 days.</p>}
      {with_.map((d) => (
        <section key={d} className="ag-day">
          <h3 className={d === refDate ? 'today' : ''}><b>{Number(d.slice(8))}</b><span>{wdName(d)}<small>{nice(d, true).replace(/^\d+ /, '').replace(/ \d{4}$/, '')}</small></span></h3>
          <ul className="ag-list">{byDay.get(d)!.map((ev) => <AgendaRow key={ev.key} ev={ev} onOpen={onOpen} />)}</ul>
        </section>
      ))}
      <button className="btn ghost" onClick={onMore}>Next 30 days</button>
    </div>
  )
}
function SearchResults({ query, refDate, visible, onOpen }: { query: string; refDate: string; visible: (e: CalEvent) => boolean; onOpen: (e: CalEvent) => void }) {
  const { state } = useApp()
  const q = query.trim().toLowerCase()
  const res = useMemo(() => buildEvents(state, addDays(refDate, -60), addDays(refDate, 365), refDate, { showDone: true })
    .filter((e) => visible(e) && (e.title.toLowerCase().includes(q) || e.detail?.toLowerCase().includes(q)))
    .filter((e, i, all) => e.kind !== 'habit' || e.date >= refDate && all.findIndex((x) => x.kind === 'habit' && x.refId === e.refId && x.date >= refDate) === i).slice(0, 80), [state, refDate, q, visible])
  return (
    <div className="ag">
      <p className="muted small">{res.length ? `${res.length}${res.length === 80 ? '+' : ''} matches from 2 months ago to a year ahead` : 'No matches.'}</p>
      <ul className="ag-list">{res.map((ev) => <li key={ev.key} className="ag-search"><span className="ag-date">{nice(ev.date, ev.date.slice(0, 4) !== refDate.slice(0, 4))}</span><ul className="ag-list"><AgendaRow ev={ev} onOpen={onOpen} /></ul></li>)}</ul>
    </div>
  )
}

/* =====================================================================
   Sidebar: mini month, calendars, tasks
   ===================================================================== */
function Sidebar({ refDate, onChipDown, onOpenTask }: {
  cursor: string; refDate: string; range: { from: string; to: string }; onPick: (d: string) => void
  onChipDown: (e: RPointerEvent, t: Task, from?: string) => void; onOpenTask: (t: Task) => void; dropDate?: string
}) {
  return (
    <div className="side-in">
      <TaskPanel refDate={refDate} onChipDown={onChipDown} onOpenTask={onOpenTask} />
    </div>
  )
}

/** Which kinds and categories show on the calendar. */
function CalFilters({ hidden, setHidden, showDone, setShowDone }: { hidden: string[]; setHidden: (v: string[]) => void; showDone: boolean; setShowDone: (v: boolean) => void }) {
  const { state } = useApp()
  const usedCats = state.categories.filter((c) => state.tasks.some((t) => t.categoryId === c.id) || state.subscriptions.some((s) => s.categoryId === c.id))
  const usedAreas = visibleAreas(state).filter((a) => state.tasks.some((t) => t.areaId === a.id) || state.habits.some((h) => h.areaId === a.id))
  const toggle = (k: string) => setHidden(hidden.includes(k) ? hidden.filter((x) => x !== k) : [...hidden, k])
  return (
    <ul className="cal-filters">
      {(['task', 'habit', 'subscription', 'income', 'maintenance', 'warranty'] as CalKind[]).map((k) => (
        <li key={k}><label className="check"><input type="checkbox" checked={!hidden.includes('kind:' + k)} onChange={() => toggle('kind:' + k)} /><i className="cal-sw" style={{ ['--c' as string]: KIND_COLOR[k] } as CSSProperties} />{KIND_LABEL[k]}</label></li>
      ))}
      {usedCats.map((c) => (
        <li key={c.id}><label className="check"><input type="checkbox" checked={!hidden.includes('cat:' + c.id)} onChange={() => toggle('cat:' + c.id)} /><i className="cal-sw" style={{ ['--c' as string]: c.color } as CSSProperties} />{c.name}</label></li>
      ))}
      {usedAreas.length > 0 && <li className="sep"><strong>Areas</strong></li>}
      {usedAreas.map((a) => (
        <li key={a.id}><label className="check"><input type="checkbox" checked={!hidden.includes('area:' + a.id)} onChange={() => toggle('area:' + a.id)} /><i className="cal-sw" style={{ ['--c' as string]: a.color } as CSSProperties} />{a.name}</label></li>
      ))}
      <li className="sep"><label className="check"><input type="checkbox" checked={showDone} onChange={() => setShowDone(!showDone)} />Show completed</label></li>
    </ul>
  )
}

/** A small menu under a toolbar button. Closes on Escape or a click outside. */
function Popover({ label, icon, badge, open, setOpen, children }: { label: string; icon: LineName; badge?: number; open: boolean; setOpen: (v: boolean) => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const down = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', down)
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('pointerdown', down); document.removeEventListener('keydown', key) }
  }, [open, setOpen])
  return (
    <div className="calpop" ref={ref}>
      <button className={`btn ghost sm icon-only ${open ? 'on' : ''}`} aria-label={label} title={label} aria-expanded={open} onClick={() => setOpen(!open)}>
        <LineIcon name={icon} size={18} />{!!badge && <span className="calpop-badge" aria-hidden="true">{badge}</span>}
      </button>
      {open && <div className="calpop-menu" role="group" aria-label={label}>{children}</div>}
    </div>
  )
}

function TaskPanel({ refDate, onChipDown, onOpenTask }: { refDate: string; onChipDown: (e: RPointerEvent, t: Task, from?: string) => void; onOpenTask: (t: Task) => void }) {
  const { state, update, toast } = useApp()
  const [text, setText] = useState('')
  const active = state.tasks.filter((t) => t.status === 'active' && !t.someday)
  const wk = addDays(refDate, 7)
  const groups: [string, Task[]][] = [
    ['Overdue', active.filter((t) => t.dueDate && taskStatus(t, refDate) === 'overdue')],
    ['Today', active.filter((t) => t.dueDate === refDate && taskStatus(t, refDate) !== 'overdue')],
    ['No date', active.filter((t) => !t.dueDate)],
    ['Next 7 days', active.filter((t) => t.dueDate && t.dueDate > refDate && t.dueDate <= wk)],
  ]
  const add = () => {
    const q = parseQuickAdd(text, refDate, state.categories)
    if (!q.title) return
    const t = taskFromQuick(q, state.settings.taskReminders)
    update((d) => { d.tasks.unshift(t) })
    toast(t.dueDate ? `Added for ${nice(t.dueDate)}` : 'Added. Drag it onto the calendar to plan it.')
    setText('')
  }
  const done = (t: Task) => { update((d) => { const i = d.tasks.findIndex((x) => x.id === t.id); d.tasks[i] = completeTask(d.tasks[i], refDate) }); toast(`${t.title} done`) }
  return (
    <div className="tp">
      <div className="tp-head" title="Drag a task onto the calendar to plan it"><b>Tasks</b><span className="spacer" />
</div>
      <form className="tp-add" onSubmit={(e) => { e.preventDefault(); add() }}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Add a task" aria-label="Add a task" />
        <button className="btn ghost sm icon-only" aria-label="Add task" disabled={!text.trim()}><LineIcon name="plus" size={18} /></button>
      </form>
      <div className="tp-list">
        {groups.map(([g, list]) => list.length > 0 && (
          <section key={g}>
            <h2 className={g === 'Overdue' ? 'neg' : ''}>{g}<span>{list.length}</span></h2>
            <ul>
              {list.slice(0, 8).map((t) => {
                const color = state.categories.find((c) => c.id === t.categoryId)?.color ?? KIND_COLOR.task
                return (
                  <li key={t.id} className="tp-item" style={{ ['--c' as string]: color } as CSSProperties} onPointerDown={(e) => { if (!(e.target as HTMLElement).closest('input,button.tp-open')) onChipDown(e, t, t.dueDate) }}>
                    <input type="checkbox" aria-label={`Mark ${t.title} done`} onChange={() => done(t)} checked={false} />
                    <button className="tp-open linklike" onClick={() => onOpenTask(t)}>
                      <span>{t.title}</span>
                      <small>{[t.dueDate && g !== 'Today' ? nice(t.dueDate) : '', t.dueTime ? labelTime(Number(t.dueTime.slice(0, 2)) * 60 + Number(t.dueTime.slice(3))) : '', t.recurrence ? 'repeats' : ''].filter(Boolean).join(' · ').replace(/^./, (c) => c.toUpperCase())}</small>
                    </button>
                    <LineIcon name="grip" size={16} />
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
        {groups.every(([, l]) => !l.length) && <p className="muted small">No open tasks. Add one above.</p>}
      </div>
    </div>
  )
}

function taskFromQuick(q: QuickAdd, reminders: number[]): Task {
  return {
    id: uid(), title: q.title, priority: q.priority ?? 'medium', status: 'active', dueDate: q.date, dueTime: q.time, durationMin: q.durationMin,
    recurrence: q.recurrence, categoryId: q.category, reminders, history: [], createdAt: today(),
    ...(!q.date && !q.recurrence ? { inbox: true } : {}), // T2: no date at all goes to the inbox
  }
}

/* ---------- Quick add with a live preview of what was understood ---------- */
function QuickAddInput({ onAdd, onMore, autoFocus }: { onAdd: () => void; onMore?: (p: Partial<Task>) => void; autoFocus?: boolean }) {
  const { state, update, toast } = useApp()
  const [text, setText] = useState('')
  const ref = today()
  const q = text.trim() ? parseQuickAdd(text, ref, state.categories) : null
  const add = () => {
    if (!q?.title) return
    const t = taskFromQuick(q, state.settings.taskReminders)
    update((d) => { d.tasks.unshift(t) })
    toast(`Added ${t.title}${t.dueDate ? ` on ${nice(t.dueDate)}` : ''}${t.dueTime ? `, ${labelTime(Number(t.dueTime.slice(0, 2)) * 60 + Number(t.dueTime.slice(3)))}` : ''}`, () => update((d) => { d.tasks = d.tasks.filter((x) => x.id !== t.id) }))
    setText('')
    onAdd()
  }
  const cat = q?.category ? state.categories.find((c) => c.id === q.category) : undefined
  return (
    <form className="qa" onSubmit={(e) => { e.preventDefault(); add() }}>
      <label className="qa-wrap"><LineIcon name="plus" size={16} />
        <input className="qa-input" value={text} onChange={(e) => setText(e.target.value)} autoFocus={autoFocus} placeholder="Quick add: Gym tomorrow 7pm 1h" aria-label="Quick add an event" />
      </label>
      {q && (
        <div className="qa-preview" role="status">
          <span className="qa-chip strong">{q.title || 'Untitled'}</span>
          <span className="qa-chip">{q.date ? nice(q.date, true) : 'No date'}</span>
          {q.time && <span className="qa-chip">{labelTime(Number(q.time.slice(0, 2)) * 60 + Number(q.time.slice(3)))}{q.durationMin ? ` · ${q.durationMin} min` : ''}</span>}
          {q.recurrence && <span className="qa-chip"><LineIcon name="repeat" size={12} /> {q.recurrence.weekdays ? 'weekdays' : `every ${q.recurrence.every > 1 ? q.recurrence.every + ' ' : ''}${q.recurrence.unit}${q.recurrence.every > 1 ? 's' : ''}`}</span>}
          {cat && <span className="qa-chip" style={{ ['--c' as string]: cat.color } as CSSProperties}><i className="dot" style={{ background: cat.color }} /> {cat.name}</span>}
          <span className="spacer" />
          {onMore && <button type="button" className="btn ghost sm" onClick={() => onMore({ title: q.title, dueDate: q.date, dueTime: q.time, durationMin: q.durationMin, recurrence: q.recurrence, categoryId: q.category, priority: q.priority ?? 'medium' })}>More options</button>}
          <button className="btn primary sm" disabled={!q.title}>Add</button>
        </div>
      )}
      {!q && onMore && <p className="hint">Try “Team call fri 10-11am”, “Pay rent 5 jan !”, “Walk every day 6:30am 30 min #health”.</p>}
    </form>
  )
}

/* ---------- Event detail ---------- */
const DAY_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
function EventDetail({ ev, refDate, onClose, onDone, onEdit, onGo, onHabit }: {
  ev: CalEvent; refDate: string; onClose: () => void; onDone: () => void; onEdit: (t: Task) => void; onGo: () => void; onHabit: (step?: number) => void
}) {
  const { state, update, toast } = useApp()
  const hb = ev.kind === 'habit' ? state.habits.find((x) => x.id === ev.refId) : undefined
  if (hb) return <HabitDetail ev={ev} hb={hb} refDate={refDate} onClose={onClose} onGo={onGo} onHabit={onHabit} />
  const t = ev.kind === 'task' ? state.tasks.find((x) => x.id === ev.refId) : undefined
  const cat = state.categories.find((c) => c.id === ev.categoryId)
  const canDone = t && t.status === 'active' && t.dueDate === ev.date && !ev.done
  return (
    <Modal title={ev.title} onClose={onClose}
      footer={<>
        {t && <button className="btn danger ghost" onClick={async () => { if (await ask({ title: t.recurrence ? 'Delete this repeating task?' : 'Delete this task?', body: t.recurrence ? 'All its future dates are deleted too.' : undefined, ok: 'Delete', danger: true })) { const before = t; update((d) => { d.tasks = d.tasks.filter((x) => x.id !== t.id); dropBlocker(d.tasks, t.id) }); toast('Deleted', () => update((d) => { d.tasks.unshift(before) })); onClose() } }}>Delete</button>}
        <span className="spacer" />
        {t && <button className="btn ghost" onClick={() => onEdit(t)}>Edit</button>}
        {!t && <button className="btn ghost" onClick={onGo}>Open</button>}
        {canDone && <button className="btn primary" onClick={onDone}><IconText name="check" size={16}>Done</IconText></button>}
      </>}>
      <div className="evd" style={{ ['--c' as string]: ev.color } as CSSProperties}>
        <p className="evd-when"><LineIcon name="clock" size={18} /><span>{nice(ev.date, true)} · {wdName(ev.date)}{isTimed(ev) ? ` · ${labelTime(ev.start!)} – ${labelTime(ev.end!)}` : ' · All day'}</span></p>
        {ev.recurring && <p><LineIcon name="repeat" size={18} /><span>Repeats{t?.recurrence ? ` every ${t.recurrence.every > 1 ? t.recurrence.every + ' ' : ''}${t.recurrence.unit}${t.recurrence.every > 1 ? 's' : ''}${t.recurrence.weekdays ? ' on weekdays' : ''}` : ''}</span></p>}
        {cat && <p><i className="dot" style={{ background: cat.color }} /><span>{cat.name}</span></p>}
        {ev.detail && <p><LineIcon name="dot" size={18} /><span>{ev.detail}</span></p>}
        {t?.notes && <p className="muted">{t.notes}</p>}
        <p>{ev.done ? <span className="pill pill-ok">Done</span> : <Pill status={ev.status} />}{t && !canDone && !ev.done && t.dueDate && t.dueDate < ev.date && <span className="muted small">Finish the {nice(t.dueDate)} one first.</span>}</p>
        {ev.kind === 'task' && !ev.done && <p className="hint">Tip: drag a block to move it, or drag its bottom edge to change the length.{ev.recurring ? ' Moving a repeating task moves the whole series.' : ''}</p>}
        {ev.date < refDate && ev.kind === 'task' && !ev.done && <p className="hint">This is in the past and still open.</p>}
      </div>
    </Modal>
  )
}

/** A timed habit on the calendar: check it in for that day, or open it in Track. */
function HabitDetail({ ev, hb, refDate, onClose, onGo, onHabit }: {
  ev: CalEvent; hb: Habit; refDate: string; onClose: () => void; onGo: () => void; onHabit: (step?: number) => void
}) {
  const target = Math.max(1, hb.target)
  const c = countOn(hb, ev.date)
  const done = c >= target
  const days = hb.days?.length && hb.days.length < 7 ? hb.days.map((d) => DAY_LONG[d].slice(0, 3)).join(', ') : 'Every day'
  const future = ev.date > refDate
  return (
    <Modal title={hb.name} onClose={onClose}
      footer={<>
        <span className="spacer" />
        <button className="btn ghost" onClick={onGo}>Open in Track</button>
        {!future && target > 1 && c > 0 && <button className="btn ghost" onClick={() => onHabit(-1)}>Undo one</button>}
        {!future && (target > 1
          ? <button className="btn primary" disabled={done} onClick={() => onHabit(1)}><IconText name="plus" size={16}>Add one</IconText></button>
          : <button className={done ? 'btn ghost' : 'btn primary'} onClick={() => { onHabit(1); onClose() }}>{done ? 'Undo' : <IconText name="check" size={16}>Done</IconText>}</button>)}
      </>}>
      <div className="evd" style={{ ['--c' as string]: ev.color } as CSSProperties}>
        <p className="evd-when"><LineIcon name="clock" size={18} /><span>{nice(ev.date, true)} · {wdName(ev.date)} · {labelTime(ev.start!)} – {labelTime(ev.end!)}</span></p>
        <p><LineIcon name="repeat" size={18} /><span>Habit · {days}</span></p>
        {target > 1 && <p><LineIcon name="dot" size={18} /><span>{c} of {target}{ev.date === refDate ? ' today' : ''}</span></p>}
        <p>{done ? <span className="pill pill-ok">Done</span> : <Pill status={ev.status} />}</p>
        {!done && <p className="hint">Tip: drag the block to change its time, or its bottom edge to change the length. It changes every day the habit is planned.</p>}
        {future && <p className="hint">You can check this in on the day.</p>}
      </div>
    </Modal>
  )
}

/** A bottom sheet that closes on Escape or a tap outside, and keeps keyboard focus inside while open. */
function Sheet({ label, className, onClose, focusFirst, children }: { label: string; className: string; onClose: () => void; focusFirst?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const back = useRef<HTMLDivElement>(null)
  useDialog(ref, onClose, { focusFirst })
  useExitAnimation(back)
  return (
    <Layer>
      <div className="backdrop" ref={back} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
        <div className={className} role="dialog" aria-modal="true" aria-label={label} ref={ref} tabIndex={-1}>{children}</div>
      </div>
    </Layer>
  )
}
