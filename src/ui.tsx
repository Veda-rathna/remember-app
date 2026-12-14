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

/* ---------- Pixel art icons (original art, see src/pixel) ---------- */
const PIXEL_ICONS = import.meta.glob('./pixel/i-*.svg', { eager: true, query: '?url', import: 'default' }) as Record<string, string>
export type PixelName = 'home' | 'tasks' | 'assets' | 'money' | 'more' | 'bell' | 'receipt' | 'chest' | 'scroll' | 'sapling'
export function PixelIcon({ name, size = 24, className }: { name: PixelName; size?: number; className?: string }) {
  return <img className={`px-icon ${className ?? ''}`} src={PIXEL_ICONS[`./pixel/i-${name}.svg`]} width={size} height={size} alt="" aria-hidden draggable={false} />
}
