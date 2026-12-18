import type React from 'react'
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { Status } from './lib/engine'
import type { State } from './lib/types'
import type { GoogleStatus, User } from './lib/sync'
import type { SyncStatus } from './lib/store'
import { Select } from './select'
import { TIPS } from './tips'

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
  /** edits made since the last successful save, and when the last save or fetch happened (ISO) */
  pending?: number
  lastSynced?: string
  /** fetch the latest data from the server now */
  refresh?: () => void | Promise<unknown>
  google?: GoogleStatus | null
  setGoogle?: (g: GoogleStatus | null) => void
  /** open a modal that lives in the app shell (search, auto-plan) */
  open?: (what: ShellModal) => void
  /** the page's own add action, shown as the header button (FAB on phones) */
  setPageAdd?: (fn: (cur: PageAdd | null) => PageAdd | null) => void
}
/** What the header add button does on the current page. */
export interface PageAdd { owner: object; label: string; run: () => void }

/**
 * Gives the header add button (FAB on phones) this page's own label and action.
 * Pass null to show no add button while this part of the page is on screen.
 */
export function usePageAdd(label: string | null, run: () => void) {
  const { setPageAdd } = useApp()
  const [owner] = useState(() => ({}))
  const runRef = useRef(run)
  runRef.current = run
  useEffect(() => {
    setPageAdd?.(() => (label === null ? { owner, label: '', run: () => {} } : { owner, label, run: () => runRef.current() }))
  }, [label, owner, setPageAdd])
  // only clear our own entry: the next page may already have set its own
  useEffect(() => () => setPageAdd?.((cur) => (cur?.owner === owner ? null : cur)), [owner, setPageAdd])
}
export type ShellModal = { kind: 'search' } | { kind: 'autoplan'; taskIds?: string[]; days?: number } | { kind: 'quick'; text: string } | { kind: 'today' }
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
/**
 * True on phones and tablets (a finger, no mouse). There we never put the cursor in a text box
 * by ourselves, because that pops the on-screen keyboard over the dialog before the person has
 * even seen it. The keyboard opens only when they tap a text box.
 */
/** True while the media query matches; follows changes (rotation, window resize). */
export function useMedia(q: string) {
  const [m, setM] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(q).matches)
  useEffect(() => {
    const mq = window.matchMedia(q)
    const h = () => setM(mq.matches)
    h()
    mq.addEventListener('change', h)
    return () => mq.removeEventListener('change', h)
  }, [q])
  return m
}

/** The CSS zoom on .app (1.25 / 1.5 on very large screens, see tokens.css). Pointer and
 * getBoundingClientRect values are in screen px; divide by this to get the app's own px. */
export const appZoom = () => {
  const el = typeof document !== 'undefined' ? document.querySelector('.app') : null
  return (el && parseFloat(getComputedStyle(el).zoom)) || 1
}

export const touchOnly = () => typeof matchMedia === 'function' && matchMedia('(hover: none) and (pointer: coarse)').matches

export function useDialog(ref: React.RefObject<HTMLElement | null>, onClose: () => void, opts: { focusFirst?: boolean } = {}) {
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    const me = {}
    dialogStack.push(me)
    const before = document.activeElement as HTMLElement | null
    const el = ref.current
    if (el && !el.contains(document.activeElement)) {
      const first = opts.focusFirst && !touchOnly() ? el.querySelector<HTMLElement>('input:not([type=checkbox]):not([type=radio]), select, textarea') : null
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
 * For a sideways-scrolling row (like Money's tabs): fades the edge that has more
 * behind it, so people can see the row scrolls, and keeps the selected item in view.
 */
export function useScrollEdges(ref: React.RefObject<HTMLElement | null>, selected?: unknown) {
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const set = () => {
      el.classList.toggle('more-start', el.scrollLeft > 4)
      el.classList.toggle('more-end', el.scrollLeft + el.clientWidth < el.scrollWidth - 4)
    }
    set()
    el.addEventListener('scroll', set, { passive: true })
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(set)
    ro?.observe(el)
    return () => { el.removeEventListener('scroll', set); ro?.disconnect() }
  }, [ref])
  useEffect(() => {
    const el = ref.current
    const on = el?.querySelector<HTMLElement>('[aria-selected=true], .on')
    if (!el || !on || el.scrollWidth <= el.clientWidth) return
    const l = on.offsetLeft - el.offsetLeft, r = l + on.offsetWidth
    if (l < el.scrollLeft + 24) el.scrollTo({ left: Math.max(0, l - 24), behavior: 'smooth' })
    else if (r > el.scrollLeft + el.clientWidth - 24) el.scrollTo({ left: r - el.clientWidth + 24, behavior: 'smooth' })
  }, [ref, selected])
}

/**
 * Renders dialogs straight into <body>, so they always cover the whole window.
 * Inside the page they could get trapped by an animated parent (a transform makes
 * `position: fixed` follow that parent instead of the window) and end up clipped.
 */
export function Layer({ children }: { children: ReactNode }) {
  return createPortal(children, document.body)
}

export const reducedMotion = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/**
 * Plays a closing animation for something that has just been removed from the page.
 * A copy of the element is left in its place (inert, not clickable, hidden from screen
 * readers), gets the `leaving` class, and is removed as soon as its animation ends.
 * Nothing stays applied afterwards.
 */
export function animateOut(el: HTMLElement | null) {
  if (!el || reducedMotion()) return
  const parent = el.parentNode ?? document.body
  const ghost = el.cloneNode(true) as HTMLElement
  ghost.classList.add('leaving')
  ghost.setAttribute('aria-hidden', 'true')
  ghost.setAttribute('inert', '')
  ghost.removeAttribute('id')
  ghost.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'))
  ghost.style.pointerEvents = 'none'
  // keep where the user had scrolled to, so the content does not jump while it fades
  const scrolled = [...el.querySelectorAll<HTMLElement>('*')].filter((n) => n.scrollTop > 0).map((n) => [n, n.scrollTop] as const)
  const next = el.isConnected ? el.nextSibling : null
  parent.insertBefore(ghost, next)
  for (const [n, top] of scrolled) {
    const path: number[] = []
    for (let c: Node | null = n; c && c !== el; c = c.parentNode) path.unshift([...(c.parentNode?.childNodes ?? [])].indexOf(c as ChildNode))
    let g: Node | undefined = ghost
    for (const i of path) g = g?.childNodes[i]
    if (g instanceof HTMLElement) g.scrollTop = top
  }
  let done = false
  const remove = () => { if (!done) { done = true; ghost.remove() } }
  ghost.addEventListener('animationend', (e) => { if (e.target === ghost) remove() })
  setTimeout(remove, 400) // in case no animation ran
}

/** Runs animateOut on the element when the component goes away. */
export function useExitAnimation(ref: React.RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const el = ref.current
    return () => animateOut(el)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
}

/** Marks a scrolling dialog body with data-more while there is more below, so CSS can show a quiet cue above the footer. */
export function useScrollCue(ref: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const check = () => {
      const more = el.scrollHeight - el.scrollTop - el.clientHeight > 4
      if (more !== (el.dataset.more === '1')) { if (more) el.dataset.more = '1'; else delete el.dataset.more }
    }
    check()
    el.addEventListener('scroll', check, { passive: true })
    const ro = new ResizeObserver(check)
    ro.observe(el)
    const mo = new MutationObserver(check)
    mo.observe(el, { childList: true, subtree: true })
    return () => { el.removeEventListener('scroll', check); ro.disconnect(); mo.disconnect() }
  }, [ref])
}

export function Modal({ title, onClose, children, footer, wide }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const back = useRef<HTMLDivElement>(null)
  useDialog(ref, () => { if (!document.querySelector('.clash-back')) onClose() }, { focusFirst: !wide })
  useExitAnimation(back)
  const body = useRef<HTMLDivElement>(null)
  useScrollCue(body)
  return (
    <Layer>
      <div className="backdrop" ref={back} onMouseDown={(e) => e.target === e.currentTarget && !wide && onClose()}>
        <div className={wide ? 'modal wide' : 'modal'} role="dialog" aria-modal="true" aria-label={title} ref={ref} tabIndex={-1}>
          <div className="modal-head">
            <h2>{title}</h2>
            <button className="icon-btn" onClick={onClose} aria-label="Close"><LineIcon name="close" size={20} /></button>
          </div>
          <div className="modal-body" ref={body}>{children}</div>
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

/** An empty place: title, one sentence, an example and one button. Pass `place` to take them from TIPS (src/tips.ts). */
export function Empty({ title, children, icon, example, action, place, text, compact }: {
  title?: string; children?: ReactNode; icon?: LineName; example?: string; action?: { label?: string; onClick: () => void }; place?: string; text?: string; compact?: boolean
}) {
  const tip = place ? TIPS[place] : undefined
  const t = title ?? tip?.title
  const ic = icon ?? tip?.icon
  const ex = example ?? tip?.example
  const body = text ?? (children === undefined ? tip?.text : undefined)
  const label = action?.label ?? tip?.actionLabel
  return (
    <div className={compact ? 'empty empty-tip empty-compact' : 'empty empty-tip'}>
      {ic && <span className="empty-icon" aria-hidden><LineIcon name={ic} size={compact ? 20 : 26} /></span>}
      {t && <h3>{t}</h3>}
      {body && <p>{body}</p>}
      {children}
      {ex && <p className="hint empty-example">For example: {ex}</p>}
      {action && label && <p><button className="btn primary" onClick={action.onClick}>{label}</button></p>}
    </div>
  )
}

export function CategorySelect({ value, onChange, emptyLabel = 'No category', label }: { value?: string; onChange: (v: string | undefined) => void; emptyLabel?: string; label?: string }) {
  const { state } = useApp()
  return (
    <Select value={value ?? ''} onChange={(e) => onChange(e.target.value || undefined)} aria-label={label}>
      <option value="">{emptyLabel}</option>
      {state.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
    </Select>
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
export function OffsetsInput({ value, onChange, label }: { value: number[]; onChange: (v: number[]) => void; label?: string }) {
  const [text, setText] = useState(value.join(', '))
  return (
    <input
      inputMode="numeric"
      aria-label={label}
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

/* ---------- The app's own confirm and message boxes (instead of the browser's) ---------- */
export interface AskOptions {
  title: string
  body?: ReactNode
  /** text of the main button; default "OK" */
  ok?: string
  /** text of the other button, or false for a message with one button */
  cancel?: string | false
  /** the main button deletes or loses something */
  danger?: boolean
}
interface AskItem extends AskOptions { id: number; done: (yes: boolean) => void }
let askSeq = 0
let askQueue: AskItem[] = []
const askSubs = new Set<() => void>()
const askEmit = () => askSubs.forEach((f) => f())

/** Shows a confirm box inside the app. Resolves true for the main button, false otherwise. */
export function ask(o: AskOptions | string): Promise<boolean> {
  const opts = typeof o === 'string' ? { title: o } : o
  return new Promise((done) => { askQueue = [...askQueue, { ...opts, id: ++askSeq, done }]; askEmit() })
}
/** Shows a message inside the app with a single OK button. */
export const tell = (title: string, body?: ReactNode) => ask({ title, body, cancel: false }).then(() => undefined)

/** Place once near the root of the page. Shows the boxes asked for by ask() and tell(), one at a time. */
export function AskHost() {
  const [, force] = useState(0)
  useEffect(() => { const f = () => force((n) => n + 1); askSubs.add(f); return () => { askSubs.delete(f) } }, [])
  const top = askQueue[0]
  if (!top) return null
  const answer = (yes: boolean) => { askQueue = askQueue.slice(1); top.done(yes); askEmit() }
  return <AskBox key={top.id} item={top} answer={answer} />
}

function AskBox({ item, answer }: { item: AskItem; answer: (yes: boolean) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const back = useRef<HTMLDivElement>(null)
  const okRef = useRef<HTMLButtonElement>(null)
  const noRef = useRef<HTMLButtonElement>(null)
  const one = item.cancel === false
  useDialog(ref, () => answer(false))
  // the safe button gets focus, so a quick Enter never deletes anything (after useDialog has noted where focus was)
  useEffect(() => { ((item.danger && !one ? noRef.current : okRef.current) ?? ref.current)?.focus({ preventScroll: true }) }, [item, one])
  useExitAnimation(back)
  return (
    <Layer>
      <div className="backdrop ask-back" ref={back} onMouseDown={(e) => { if (e.target === e.currentTarget) answer(false) }}>
        <div className="ask" role="alertdialog" aria-modal="true" aria-labelledby={`ask-t-${item.id}`} aria-describedby={item.body ? `ask-b-${item.id}` : undefined} ref={ref} tabIndex={-1}>
          {item.danger && <span className="ask-icon" aria-hidden="true"><LineIcon name="warn" size={20} /></span>}
          <h2 id={`ask-t-${item.id}`}>{item.title}</h2>
          {item.body && <div className="ask-body" id={`ask-b-${item.id}`}>{item.body}</div>}
          <div className="ask-foot">
            {!one && <button ref={noRef} className="btn ghost" onClick={() => answer(false)}>{item.cancel || 'Cancel'}</button>}
            <button ref={okRef} className={item.danger ? 'btn danger-solid' : 'btn primary'} onClick={() => answer(true)}>{item.ok ?? 'OK'}</button>
          </div>
        </div>
      </div>
    </Layer>
  )
}

/* ---------- Tooltips drawn by the app (instead of the browser's title pop-ups) ---------- */
/**
 * Place once near the root. Any element with a `title` gets the app's own tooltip:
 * the title is moved to data-tip (so the browser shows nothing), and kept as the
 * accessible name where the element had no other text.
 */
export function TipHost() {
  const [tip, setTip] = useState<{ text: string; x: number; y: number; below: boolean; id: number } | null>(null)
  useEffect(() => {
    const canHover = window.matchMedia?.('(hover: hover)').matches
    let timer = 0, seq = 0
    let current: HTMLElement | null = null
    const adopt = (el: HTMLElement) => {
      const t = el.getAttribute('title')
      if (t === null) return
      el.removeAttribute('title')
      if (t) el.dataset.tip = t
      if (t && !el.getAttribute('aria-label') && !el.getAttribute('aria-labelledby') && !(el.textContent ?? '').trim()) el.setAttribute('aria-label', t)
    }
    const find = (n: EventTarget | null) => {
      let el = n instanceof Element ? (n.closest('[title], [data-tip]') as HTMLElement | null) : null
      if (el) adopt(el)
      if (el && !el.dataset.tip) el = null
      return el
    }
    const show = (el: HTMLElement, delay: number) => {
      clearTimeout(timer)
      current = el
      timer = window.setTimeout(() => {
        if (current !== el || !el.isConnected || !el.dataset.tip) return
        const r = el.getBoundingClientRect()
        const below = r.top < 48
        const z = appZoom() // the tip is zoomed like the app (tokens.css), so place it in its own px
        setTip({ text: el.dataset.tip, x: Math.min(Math.max(r.left + r.width / 2, 12), window.innerWidth - 12) / z, y: (below ? r.bottom + 8 : r.top - 8) / z, below, id: ++seq })
      }, delay)
    }
    const hide = () => { clearTimeout(timer); current = null; setTip(null) }
    const over = (e: PointerEvent) => {
      const el = find(e.target)
      if (el === current) return
      if (!el) { hide(); return }
      if (e.pointerType === 'mouse' && canHover) show(el, 450)
    }
    const focus = (e: FocusEvent) => { const el = find(e.target); if (el && (e.target as HTMLElement).matches?.(':focus-visible')) show(el, 300); else hide() }
    // strip titles as soon as they appear, so even a fast hover never gets the browser's box
    const strip = (root: ParentNode) => root.querySelectorAll<HTMLElement>('[title]').forEach((el) => { if (el.tagName !== 'svg' && !el.closest('svg')) adopt(el) })
    strip(document)
    const mo = new MutationObserver((list) => {
      for (const m of list) {
        if (m.type === 'attributes' && m.target instanceof HTMLElement) adopt(m.target)
        else m.addedNodes.forEach((n) => { if (n instanceof HTMLElement) { if (n.hasAttribute('title')) adopt(n); strip(n) } })
      }
    })
    mo.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['title'] })
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') hide() }
    document.addEventListener('pointerover', over)
    document.addEventListener('focusin', focus)
    document.addEventListener('pointerdown', hide, true)
    document.addEventListener('scroll', hide, true)
    window.addEventListener('keydown', key)
    return () => {
      mo.disconnect(); clearTimeout(timer)
      document.removeEventListener('pointerover', over)
      document.removeEventListener('focusin', focus)
      document.removeEventListener('pointerdown', hide, true)
      document.removeEventListener('scroll', hide, true)
      window.removeEventListener('keydown', key)
    }
  }, [])
  if (!tip) return null
  return (
    <Layer>
      <div key={tip.id} className={tip.below ? 'tip below' : 'tip'} role="tooltip" style={{ left: tip.x, top: tip.y }}>{tip.text}</div>
    </Layer>
  )
}

/* ---------- Thin line icons (original, 24px grid, 1.6 stroke) ---------- */
const LINE_ICONS = {
  home: <><path d="M3 11.5 12 4l9 7.5" /><path d="M5.5 9.8V20h13V9.8" /><path d="M10 20v-5.5h4V20" /></>,
  tasks: <><rect x="4" y="4" width="16" height="16" rx="1" /><path d="m8 12.2 2.8 2.8L16.5 9" /></>,
  assets: <><circle cx="12" cy="12" r="3.2" /><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1" /></>,
  money: <><path d="M3 7h18v10H3z" /><circle cx="12" cy="12" r="2.6" /><path d="M6 10v4M18 10v4" /></>,
  more: <><path d="M4 7h16M4 12h16M4 17h10" /></>,
  dots: <><circle cx="5.5" cy="12" r="1.3" fill="currentColor" /><circle cx="12" cy="12" r="1.3" fill="currentColor" /><circle cx="18.5" cy="12" r="1.3" fill="currentColor" /></>,
  settings: <><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="17" r="2" /></>,
  bell: <><path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15z" /><path d="M10 20.5h4" /></>,
  receipt: <><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" /><path d="M9 8h6M9 12h6" /></>,
  income: <><path d="M12 20V6M6.5 11.5 12 6l5.5 5.5" /><path d="M4 20h16" /></>,
  scroll: <><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5" /><path d="M4 15v5h16v-5" /></>,
  logo: <><path d="M12 11C8.5 9.5 8.5 4.5 12 3C15.5 4.5 15.5 9.5 12 11Z" /><path d="M13 12C14.5 8.5 19.5 8.5 21 12C19.5 15.5 14.5 15.5 13 12Z" /><path d="M12 13C15.5 14.5 15.5 19.5 12 21C8.5 19.5 8.5 14.5 12 13Z" /><path d="M11 12C9.5 15.5 4.5 15.5 3 12C4.5 8.5 9.5 8.5 11 12Z" /><circle cx="12" cy="12" r="1.15" fill="currentColor" stroke="none" /></>,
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
  gift: <><rect x="3.5" y="8" width="17" height="4" /><path d="M5 12v8.5h14V12M12 8v12.5" /><path d="M12 8C10.5 4.5 6.5 4.5 7.5 7c.4 1 2.5 1 4.5 1M12 8c1.5-3.5 5.5-3.5 4.5-1-.4 1-2.5 1-4.5 1" /></>,
  card: <><rect x="3" y="6" width="18" height="12.5" /><path d="M3 10h18M6.5 15h4" /></>,
  mic: <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" /></>,
  stop: <rect x="6.5" y="6.5" width="11" height="11" />,
  phone: <><rect x="7" y="3" width="10" height="18" /><path d="M11 18h2" /></>,
  review: <><path d="M4 4.5h16v11H8.5L4 19.5z" /><path d="m8.5 10 2.3 2.3L15.5 8" /></>,
  skip: <><path d="M6 5.5v13l9-6.5z" /><path d="M18 5.5v13" /></>,
  calendar: <><rect x="3.5" y="5" width="17" height="15.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /><path d="M7.5 13.5h3v3h-3z" /></>,
  chevLeft: <path d="m14.5 5.5-6.5 6.5 6.5 6.5" />,
  chevRight: <path d="m9.5 5.5 6.5 6.5-6.5 6.5" />,
  chevDown: <path d="m6 9.5 6 6 6-6" />,
  search: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="m15.5 15.5 5 5" /></>,
  panel: <><rect x="3.5" y="4.5" width="17" height="15" /><path d="M9.5 4.5v15M5.5 8.5h2M5.5 11.5h2" /></>,
  sidePanel: <><rect x="3.5" y="4.5" width="17" height="15" rx="2" /><path d="M14.5 4.5v15" /></>,
  pin: <><path d="M9 3.5h6M10 3.5v6l-3 3.5h10l-3-3.5v-6M12 13v7.5" /></>,
  filter: <path d="M4 7h16M7 12h10M10 17h4" />,
  users: <><circle cx="9" cy="8.5" r="3.5" /><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5" /><path d="M15.5 5.2a3.5 3.5 0 0 1 0 6.6M18 14.8c1.9.8 3.1 2.5 3.5 5.2" /></>,
  person: <><circle cx="12" cy="8" r="4" /><path d="M4.5 20.5c.8-4 3.6-6 7.5-6s6.7 2 7.5 6" /></>,
  suitcase: <><rect x="3.5" y="7" width="17" height="12.5" rx="1.5" /><path d="M9 7V4.5h6V7M8 7v12.5M16 7v12.5" /></>,
  trend: <><path d="M3.5 17.5 9 12l3.5 3.5 8-8" /><path d="M15 7.5h5.5V13" /></>,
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
