import type React from 'react'
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import type { Status } from './lib/engine'
import type { State } from './lib/types'

export interface Ctx {
  state: State
  update: (fn: (d: State) => void) => void
  replace: (s: State) => void
  toast: (msg: string, undo?: () => void) => void
  go: (tab: Tab, focus?: string) => void
  focus?: string
}
export type Tab = 'home' | 'tasks' | 'assets' | 'money' | 'more'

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

export function Modal({ title, onClose, children, footer, wide }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelector('.clash-back') && close.current()
    window.addEventListener('keydown', k)
    if (!wide) ref.current?.querySelector<HTMLElement>('input:not([type=checkbox]), select, textarea')?.focus()
    return () => window.removeEventListener('keydown', k)
  }, [wide])
  return (
    <div className="backdrop" onMouseDown={(e) => e.target === e.currentTarget && !wide && onClose()}>
      <div className={wide ? 'modal wide' : 'modal'} role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">✕</button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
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

export function CategorySelect({ value, onChange }: { value?: string; onChange: (v: string | undefined) => void }) {
  const { state } = useApp()
  return (
    <select value={value ?? ''} onChange={(e) => onChange(e.target.value || undefined)}>
      <option value="">No category</option>
      {state.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
    </select>
  )
}

export function CatDot({ id }: { id?: string }) {
  const { state } = useApp()
  const c = state.categories.find((x) => x.id === id)
  if (!c) return null
  return <span className="cat"><span className="dot" style={{ background: c.color }} />{c.name}</span>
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
const LINE_ICONS: Record<string, ReactNode> = {
  home: <><path d="M3 11.5 12 4l9 7.5" /><path d="M5.5 9.8V20h13V9.8" /><path d="M10 20v-5.5h4V20" /></>,
  tasks: <><rect x="4" y="4" width="16" height="16" rx="1" /><path d="m8 12.2 2.8 2.8L16.5 9" /></>,
  assets: <><circle cx="12" cy="12" r="3.2" /><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1" /></>,
  money: <><path d="M3 7h18v10H3z" /><circle cx="12" cy="12" r="2.6" /><path d="M6 10v4M18 10v4" /></>,
  more: <><path d="M4 7h16M4 12h16M4 17h10" /></>,
  bell: <><path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15z" /><path d="M10 20.5h4" /></>,
  receipt: <><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" /><path d="M9 8h6M9 12h6" /></>,
  income: <><path d="M12 20V6M6.5 11.5 12 6l5.5 5.5" /><path d="M4 20h16" /></>,
  scroll: <><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5" /><path d="M4 15v5h16v-5" /></>,
  logo: <><path d="M12 2.5 20.5 7.5v9L12 21.5 3.5 16.5v-9z" /><path d="M12 7.5v9M8 9.8l8 4.4M16 9.8l-8 4.4" /></>,
}
export type LineName = 'home' | 'tasks' | 'assets' | 'money' | 'more' | 'bell' | 'receipt' | 'income' | 'scroll' | 'logo'
export function LineIcon({ name, size = 22 }: { name: LineName; size?: number }) {
  return (
    <svg className="line-icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="square" strokeLinejoin="miter" aria-hidden>
      {LINE_ICONS[name]}
    </svg>
  )
}
