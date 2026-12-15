import type React from 'react'
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { Status } from './lib/engine'
import type { State } from './lib/types'
import type { GoogleStatus, User } from './lib/sync'
import type { SyncStatus } from './lib/store'

export interface Ctx {
  state: State
  update: (fn: (d: State) => void) => void
  replace: (s: State) => void
  toast: (msg: string, undo?: () => void) => void
  go: (tab: Tab, focus?: string) => void
  focus?: string
  user?: User
  sync?: SyncStatus
  signOut?: () => void
  /** fetch the latest data from the server now */
  refresh?: () => void
  google?: GoogleStatus | null
  setGoogle?: (g: GoogleStatus | null) => void
  /** open a modal that lives in the app shell (search, auto-plan) */
  open?: (what: ShellModal) => void
}
export type ShellModal = { kind: 'search' } | { kind: 'autoplan'; taskIds?: string[]; days?: number }
export type Tab = 'home' | 'calendar' | 'tasks' | 'track' | 'assets' | 'money' | 'settings' | 'notifications'

export const AppCtx = createContext<Ctx>(null as unknown as Ctx)
export const useApp = () => useContext(AppCtx)

export function money(n: number | undefined, currency = 'INR') {
  if (n === undefined || Number.isNaN(n)) return '—'
  try {
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency, maximumFractionDigits: n % 1 ? 2 : 0 }).format(n)
  } catch {
    return `${currency} ${n.toFixed(0)}`
  }
}

const LABEL: Record<Status, string> = { overdue: 'Overdue', due: 'Due today', soon: 'Due soon', ok: 'On track', none: '' }
export function Pill({ status, text }: { status: Status; text?: string }) {
  if (status === 'none' && !text) return null
  return <span className={`pill pill-${status}`}>{text ?? LABEL[status]}</span>
}

// Open dialogs, newest last. Only the top one reacts to Escape and Tab.
const dialogStack: object[] = []
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * Makes an element behave like a proper dialog for keyboard and screen reader users:
 * Escape closes it, Tab stays inside it, and focus goes back to where it was when it closes.
 */
export function useDialog(ref: React.RefObject<HTMLElement | null>, onClose: () => void, opts: { focusFirst?: boolean } = {}) {
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    const me = {}
    dialogStack.push(me)
    const before = document.activeElement as HTMLElement | null
    const el = ref.current
    if (el && !el.contains(document.activeElement)) {
      const first = opts.focusFirst ? el.querySelector<HTMLElement>('input:not([type=checkbox]):not([type=radio]), select, textarea') : null
      ;(first ?? el).focus({ preventScroll: true })
    }
    const k = (e: KeyboardEvent) => {
      if (dialogStack[dialogStack.length - 1] !== me || !ref.current) return
      if (e.key === 'Escape') { e.preventDefault(); close.current(); return }
      if (e.key !== 'Tab') return
      const items = [...ref.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => x.offsetParent !== null)
      if (!items.length) { e.preventDefault(); return }
      const a = items[0], b = items[items.length - 1]
      if (e.shiftKey && (document.activeElement === a || document.activeElement === ref.current)) { e.preventDefault(); b.focus() }
      else if (!e.shiftKey && document.activeElement === b) { e.preventDefault(); a.focus() }
    }
    window.addEventListener('keydown', k)
    return () => {
      window.removeEventListener('keydown', k)
      dialogStack.splice(dialogStack.indexOf(me), 1)
      if (before && document.contains(before)) before.focus({ preventScroll: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
}

/**
 * Renders dialogs straight into <body>, so they always cover the whole window.
 * Inside the page they could get trapped by an animated parent (a transform makes
 * `position: fixed` follow that parent instead of the window) and end up clipped.
 */
export function Layer({ children }: { children: ReactNode }) {
  return createPortal(children, document.body)
}

export function Modal({ title, onClose, children, footer, wide }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  useDialog(ref, () => { if (!document.querySelector('.clash-back')) onClose() }, { focusFirst: !wide })
  return (
    <Layer>
      <div className="backdrop" onMouseDown={(e) => e.target === e.currentTarget && !wide && onClose()}>
        <div className={wide ? 'modal wide' : 'modal'} role="dialog" aria-modal="true" aria-label={title} ref={ref} tabIndex={-1}>
          <div className="modal-head">
            <h2>{title}</h2>
            <button className="icon-btn" onClick={onClose} aria-label="Close"><LineIcon name="close" size={20} /></button>
          </div>
          <div className="modal-body">{children}</div>
          {footer && <div className="modal-foot">{footer}</div>}
        </div>
      </div>
    </Layer>
  )
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="hint">{hint}</span>}
    </label>
  )
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      {children}
    </div>
  )
}

export function CategorySelect({ value, onChange, emptyLabel = 'No category', label }: { value?: string; onChange: (v: string | undefined) => void; emptyLabel?: string; label?: string }) {
  const { state } = useApp()
  return (
    <select value={value ?? ''} onChange={(e) => onChange(e.target.value || undefined)} aria-label={label}>
      <option value="">{emptyLabel}</option>
      {state.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
    </select>
  )
}

/** Category dot and name. With `sep`, adds " · " after it, so the text that follows reads as the next part of the line. */
export function CatDot({ id, sep }: { id?: string; sep?: boolean }) {
  const { state } = useApp()
  const c = state.categories.find((x) => x.id === id)
  if (!c) return null
  return <><span className="cat"><span className="dot" style={{ background: c.color }} />{c.name}</span>{sep ? ' · ' : null}</>
}

/** Comma separated day offsets, e.g. "30, 7, 1". */
export function OffsetsInput({ value, onChange }: { value: number[]; onChange: (v: number[]) => void }) {
  const [text, setText] = useState(value.join(', '))
  return (
    <input
      inputMode="numeric"
      value={text}
      onChange={(e) => {
        setText(e.target.value)
        const v = e.target.value.split(/[,\s]+/).map(Number).filter((n) => Number.isFinite(n) && n >= 0 && n <= 365)
        onChange([...new Set(v)].sort((a, b) => b - a))
      }}
      placeholder="e.g. 7, 1, 0"
    />
  )
}

export const num = (s: string): number | undefined => (s.trim() === '' || Number.isNaN(Number(s)) ? undefined : Number(s))

/** Counts up to the value with an ease-out animation. */
export function AnimatedNumber({ value, format }: { value: number; format: (n: number) => string }) {
  const [shown, setShown] = useState(value)
  const from = useRef(0)
  useEffect(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const start = performance.now()
    const a = from.current
    const dur = reduce ? 0 : 700
    let raf = 0
    const step = (t: number) => {
      const k = dur ? Math.min(1, (t - start) / dur) : 1
      const e = 1 - Math.pow(1 - k, 3)
      setShown(a + (value - a) * e)
      if (k < 1) raf = requestAnimationFrame(step)
      else from.current = value
    }
    raf = requestAnimationFrame(step)
    return () => { cancelAnimationFrame(raf); from.current = value }
  }, [value])
  return <>{format(Math.round(shown))}</>
}

/** Circular progress ring; animates when the value changes. */
export function Ring({ pct, size = 84, stroke = 9, tone = 'brand', children }: { pct: number; size?: number; stroke?: number; tone?: 'brand' | 'ok' | 'warn' | 'over' | 'light'; children?: ReactNode }) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const [p, setP] = useState(0)
  useEffect(() => { const h = requestAnimationFrame(() => setP(Math.max(0, Math.min(1, pct)))); return () => cancelAnimationFrame(h) }, [pct])
  return (
    <span className={`ring ring-${tone}`} style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} className="ring-track" fill="none" />
        <circle cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} className="ring-val" fill="none" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - p)} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </svg>
      <span className="ring-label">{children}</span>
    </span>
  )
}

export function Progress({ pct, tone = 'brand' }: { pct: number; tone?: string }) {
  const [p, setP] = useState(0)
  useEffect(() => { const h = requestAnimationFrame(() => setP(Math.max(0, Math.min(1, pct)))); return () => cancelAnimationFrame(h) }, [pct])
  return <span className={`progress progress-${tone}`}><span style={{ width: `${p * 100}%` }} /></span>
}

/** Stagger index for list entry animations. */
export const stagger = (i: number) => ({ ['--i' as string]: Math.min(i, 12) }) as React.CSSProperties

/* ---------- Thin line icons (original, 24px grid, 1.6 stroke) ---------- */
const LINE_ICONS = {
  home: <><path d="M3 11.5 12 4l9 7.5" /><path d="M5.5 9.8V20h13V9.8" /><path d="M10 20v-5.5h4V20" /></>,
  tasks: <><rect x="4" y="4" width="16" height="16" rx="1" /><path d="m8 12.2 2.8 2.8L16.5 9" /></>,
  assets: <><circle cx="12" cy="12" r="3.2" /><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1" /></>,
  money: <><path d="M3 7h18v10H3z" /><circle cx="12" cy="12" r="2.6" /><path d="M6 10v4M18 10v4" /></>,
  more: <><path d="M4 7h16M4 12h16M4 17h10" /></>,
  settings: <><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="17" r="2" /></>,
  bell: <><path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15z" /><path d="M10 20.5h4" /></>,
  receipt: <><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" /><path d="M9 8h6M9 12h6" /></>,
  income: <><path d="M12 20V6M6.5 11.5 12 6l5.5 5.5" /><path d="M4 20h16" /></>,
  scroll: <><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5" /><path d="M4 15v5h16v-5" /></>,
  logo: <><path d="M12 2.5 20.5 7.5v9L12 21.5 3.5 16.5v-9z" /><path d="M12 7.5v9M8 9.8l8 4.4M16 9.8l-8 4.4" /></>,
  check: <path d="M5 12.5 9.5 17 19 7.5" />,
  repeat: <><path d="M4.5 11a7.5 7.5 0 0 1 13-4.6" /><path d="M18 3v4h-4" /><path d="M19.5 13a7.5 7.5 0 0 1-13 4.6" /><path d="M6 21v-4h4" /></>,
  wrench: <path d="M20 7.5a4 4 0 0 1-5.5 3.7L7 18.7a1.9 1.9 0 0 1-2.7-2.7l7.5-7.5A4 4 0 0 1 16.5 4l-2.3 2.3.6 2.9 2.9.6z" />,
  shield: <path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z" />,
  chart: <><path d="M5 20v-8M11 20V5M17 20v-5" /><path d="M3 20.5h18" /></>,
  plan: <><rect x="5" y="4.5" width="14" height="16.5" /><path d="M9 4.5V3h6v1.5" /><path d="M8.5 10h7M8.5 13.5h7M8.5 17h4" /></>,
  file: <><path d="M6 3h8l4 4v14H6z" /><path d="M14 3v4h4" /></>,
  copy: <><rect x="8.5" y="8.5" width="11.5" height="11.5" /><path d="M15.5 8.5V4H4v11.5h4.5" /></>,
  download: <><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5" /><path d="M4 15v5h16v-5" /></>,
  back: <><path d="M20 12H4.5" /><path d="m10 6-6 6 6 6" /></>,
  up: <><path d="M12 20V4.5" /><path d="m6 10 6-6 6 6" /></>,
  down: <><path d="M12 4v15.5" /><path d="m6 14 6 6 6-6" /></>,
  undo: <><path d="M9 14 4 9l5-5" /><path d="M4 9h10a6 6 0 0 1 0 12h-3" /></>,
  redo: <><path d="m15 14 5-5-5-5" /><path d="M20 9H10a6 6 0 0 0 0 12h3" /></>,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  warn: <><path d="M12 3.5 21.5 20h-19z" /><path d="M12 9.5v5M12 16.8v.4" /></>,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7v5l3.5 2" /></>,
  play: <path d="M7.5 5v14l11-7z" />,
  pause: <path d="M8.5 5v14M15.5 5v14" />,
  bike: <><circle cx="6" cy="16" r="3.5" /><circle cx="18" cy="16" r="3.5" /><path d="m6 16 4-7h5l3 7" /><path d="M8.5 9h3M14 9l-1.5-3h3" /></>,
  plug: <><path d="M9 3v5M15 3v5" /><path d="M6 8h12v3a6 6 0 0 1-12 0z" /><path d="M12 17v4" /></>,
  laptop: <><rect x="5" y="5" width="14" height="10" /><path d="M2.5 19h19" /></>,
  building: <><path d="M4.5 21V5h9.5v16M14 9.5h5.5V21" /><path d="M2.5 21h19M7.5 9h3.5M7.5 12.5h3.5M7.5 16h3.5" /></>,
  box: <><path d="M3.5 7.5 12 3l8.5 4.5v9L12 21l-8.5-4.5z" /><path d="M3.5 7.5 12 12l8.5-4.5M12 12v9" /></>,
  store: <><path d="M4 9.5 5.5 4h13L20 9.5zM5 9.5V20h14V9.5" /><path d="M10 20v-5h4v5" /></>,
  code: <path d="m8.5 7-5 5 5 5M15.5 7l5 5-5 5" />,
  bank: <><path d="M3 9.5 12 4l9 5.5z" /><path d="M5.5 10v8M10 10v8M14 10v8M18.5 10v8M3 20.5h18" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  dot: <circle cx="12" cy="12" r="2" />,
  flame: <><path d="M12 21c-3.9 0-6.5-2.6-6.5-6.2 0-3.4 2.4-5.4 3.6-8.3.6 1.9 1.6 3 2.9 3.6.2-2.8 1.3-5 3.3-6.6-.1 3.4 3.2 5.9 3.2 10.8 0 3.9-2.7 6.7-6.5 6.7z" /><path d="M12 21c-1.6 0-2.7-1.1-2.7-2.7 0-1.8 1.6-2.6 2.2-4.3 1 1 3.2 2.3 3.2 4.3 0 1.6-1.1 2.7-2.7 2.7z" /></>,
  target: <><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="4.5" /><circle cx="12" cy="12" r=".8" /></>,
  timer: <><circle cx="12" cy="13.5" r="7.5" /><path d="M12 9.5v4l2.5 2M9.5 3h5M12 3v3M18.5 6.5l1.5-1.5" /></>,
  tag: <><path d="M3.5 12.5V4h8.5l8.5 8.5-8 8z" /><circle cx="8" cy="8.5" r="1.3" /></>,
  clip: <path d="M19 11.5 11.8 18.7a4.6 4.6 0 0 1-6.5-6.5l7.6-7.6a3.1 3.1 0 0 1 4.4 4.4l-7.4 7.4a1.5 1.5 0 0 1-2.2-2.2l6.8-6.8" />,
  wand: <><path d="M4 20 15 9M13 7l4 4" /><path d="M18 3v3M16.5 4.5h3M20 9v2M19 10h2M9 3v2M8 4h2" /></>,
  sync: <><path d="M4.5 11a7.5 7.5 0 0 1 13.2-4.8L20 8.5" /><path d="M20 4v4.5h-4.5" /><path d="M19.5 13a7.5 7.5 0 0 1-13.2 4.8L4 15.5" /><path d="M4 20v-4.5h4.5" /></>,
  piggy: <><path d="M5 11a7 6 0 0 1 12.5-3.5L20 7v4l1.5 1v3l-2 .5-1.5 2.5v2.5h-3V18h-4v2.5H8V18a6 6 0 0 1-3-7z" /><path d="M10 7.5h4" /><circle cx="16" cy="11" r=".6" /></>,
  card: <><rect x="3" y="6" width="18" height="12.5" /><path d="M3 10h18M6.5 15h4" /></>,
  stop: <rect x="6.5" y="6.5" width="11" height="11" />,
  phone: <><rect x="7" y="3" width="10" height="18" /><path d="M11 18h2" /></>,
  review: <><path d="M4 4.5h16v11H8.5L4 19.5z" /><path d="m8.5 10 2.3 2.3L15.5 8" /></>,
  skip: <><path d="M6 5.5v13l9-6.5z" /><path d="M18 5.5v13" /></>,
  calendar: <><rect x="3.5" y="5" width="17" height="15.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /><path d="M7.5 13.5h3v3h-3z" /></>,
  chevLeft: <path d="m14.5 5.5-6.5 6.5 6.5 6.5" />,
  chevRight: <path d="m9.5 5.5 6.5 6.5-6.5 6.5" />,
  search: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="m15.5 15.5 5 5" /></>,
  panel: <><rect x="3.5" y="4.5" width="17" height="15" /><path d="M9.5 4.5v15M5.5 8.5h2M5.5 11.5h2" /></>,
  sidePanel: <><rect x="3.5" y="4.5" width="17" height="15" rx="2" /><path d="M14.5 4.5v15" /></>,
  pin: <><path d="M9 3.5h6M10 3.5v6l-3 3.5h10l-3-3.5v-6M12 13v7.5" /></>,
  filter: <path d="M4 7h16M7 12h10M10 17h4" />,
  grip: <path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" strokeWidth={3} />,
} satisfies Record<string, ReactNode>
export type LineName = keyof typeof LINE_ICONS
/** Icon followed by text, nicely spaced. */
export function IconText({ name, children, size = 18 }: { name: LineName; children?: ReactNode; size?: number }) {
  return <span className="icon-text"><LineIcon name={name} size={size} />{children}</span>
}
export function LineIcon({ name, size = 22 }: { name: LineName; size?: number }) {
  return (
    <svg className="line-icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {LINE_ICONS[name]}
    </svg>
  )
}
