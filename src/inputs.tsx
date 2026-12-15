// The app's own pickers for time, duration, dates, amounts and small numbers.
// Each one is a text box you can type into (it understands "730pm", "1h30", "tomorrow",
// "1.2 lakh"...) plus a panel for tapping, which opens as a small popover on wide
// screens and as a bottom sheet on phones. All of them work by keyboard alone.
import type React from 'react'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Layer, LineIcon } from './ui'
import { today } from './lib/dates'
import {
  addDaysIso, currencySymbol, dateOf, formatDate, formatDuration, formatTime, groupAmount, hmToMin, isoOf, minToHm, monthGrid,
  parseAmountText, parseDateText, parseDurationText, parseTimeText, shortDuration,
} from './lib/inputs'

const pad = (n: number) => String(n).padStart(2, '0')
const isPhone = () => window.innerWidth < 600
const coarse = () => !!window.matchMedia?.('(pointer: coarse)').matches && isPhone()

// ---------- shared popover ----------

/**
 * Floating panel under (or above) the anchor; a bottom sheet on phones.
 * Escape closes it, Tab stays inside it, and arrow keys move between buttons
 * of any element marked with data-cols.
 */
function Popover({ anchor, onClose, label, children, focusInside, className = '' }: {
  anchor: React.RefObject<HTMLElement | null>; onClose: (refocus?: boolean) => void; label: string; children: ReactNode; focusInside: boolean; className?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const sheet = isPhone()
  const [pos, setPos] = useState<React.CSSProperties>({ left: -9999, top: 0 })
  const close = useRef(onClose)
  close.current = onClose

  useLayoutEffect(() => {
    if (sheet) { setPos({}); return }
    const place = () => {
      const a = anchor.current, p = ref.current
      if (!a || !p) return
      const r = a.getBoundingClientRect()
      const w = Math.max(p.offsetWidth, 0), h = p.offsetHeight
      const vw = window.innerWidth, vh = window.innerHeight
      let left = Math.min(r.left, vw - w - 8)
      left = Math.max(8, left)
      const below = r.bottom + 6, above = r.top - 6 - h
      const top = below + h <= vh - 8 || above < 8 ? Math.max(8, Math.min(below, vh - h - 8)) : above
      setPos({ left, top })
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true) }
  }, [anchor, sheet])

  useEffect(() => {
    if (focusInside || sheet) {
      const p = ref.current
      const first = p?.querySelector<HTMLElement>('[data-current="true"]') ?? p?.querySelector<HTMLElement>('[data-cols] button:not([disabled])') ?? p?.querySelector<HTMLElement>('button:not([disabled])')
      first?.focus({ preventScroll: true })
    }
    const down = (e: PointerEvent) => {
      const t = e.target as Node
      if (ref.current?.contains(t) || anchor.current?.contains(t)) return
      close.current(false)
    }
    document.addEventListener('pointerdown', down, true)
    return () => document.removeEventListener('pointerdown', down, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const onKey = (e: React.KeyboardEvent) => {
    e.stopPropagation() // keep the dialog underneath from reacting too
    if (e.key === 'Escape') { e.preventDefault(); close.current(true); return }
    if (e.key === 'Tab') {
      const items = [...ref.current!.querySelectorAll<HTMLElement>('button:not([disabled]):not([tabindex="-1"]), input')]
      if (!items.length) return
      const i = items.indexOf(document.activeElement as HTMLElement)
      e.preventDefault()
      items[(i + (e.shiftKey ? -1 : 1) + items.length) % items.length].focus()
      return
    }
    const grid = (e.target as HTMLElement).closest<HTMLElement>('[data-cols]')
    if (!grid || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return
    const cols = Number(grid.dataset.cols)
    const btns = [...grid.querySelectorAll<HTMLButtonElement>('button')]
    const i = btns.indexOf(e.target as HTMLButtonElement)
    if (i < 0) return
    const d = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' ? -cols : cols
    const n = btns[i + d]
    if (n) { e.preventDefault(); n.focus() }
  }

  const panel = (
    <div ref={ref} className={`fld-pop ${sheet ? 'fld-sheet' : ''} ${className}`} style={pos} role="dialog" aria-label={label} onKeyDown={onKey}>
      {sheet && <div className="fld-grab" aria-hidden="true" />}
      {children}
    </div>
  )
  return (
    <Layer>
      {sheet ? <div className="fld-back" onPointerDown={(e) => { if (e.target === e.currentTarget) { e.preventDefault(); close.current(false) } }}>{panel}</div> : panel}
    </Layer>
  )
}

/** Text box that keeps its own text while typing and commits on Enter or leaving. */
function useDraft(shown: string) {
  const [text, setText] = useState(shown)
  const [editing, setEditing] = useState(false)
  const [bad, setBad] = useState(false)
  useEffect(() => { if (!editing) setText(shown) }, [shown, editing])
  return { text: editing ? text : shown, setText, editing, setEditing, bad, setBad }
}

// ---------- time ----------

const HOURS = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
const MINUTES = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55]

/**
 * A time of day ("HH:mm"). Type "7", "730pm" or "19:30", press Up/Down to move by
 * 15 minutes, or open the panel to tap an hour and a minute.
 */
export function TimeInput({ value, onChange, optional, disabled, label, placeholder, id }: {
  value?: string; onChange: (v: string | undefined) => void; optional?: boolean; disabled?: boolean; label?: string; placeholder?: string; id?: string
}) {
  const box = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState<false | 'click' | 'key'>(false)
  const d = useDraft(formatTime(value))

  const commit = () => {
    d.setEditing(false)
    const t = d.text.trim()
    if (!t) { if (optional) onChange(undefined); return }
    const v = parseTimeText(t)
    if (v) { d.setBad(false); if (v !== value) onChange(v) }
    else { d.setBad(true); setTimeout(() => d.setBad(false), 1400) }
  }
  const step = (n: number) => {
    const base = parseTimeText(d.text) ?? value ?? '09:00'
    let m = hmToMin(base)
    m = n > 0 ? Math.floor(m / 15) * 15 + 15 : Math.ceil(m / 15) * 15 - 15
    d.setEditing(false)
    onChange(minToHm(m))
  }
  const close = (refocus?: boolean) => { setOpen(false); if (refocus) input.current?.focus() }

  return (
    <div className={`fld ${d.bad ? 'bad' : ''} ${disabled ? 'off' : ''}`} ref={box}>
      <input ref={input} id={id} value={d.text} disabled={disabled} readOnly={coarse()} aria-label={label} placeholder={placeholder ?? (optional ? 'Any time' : 'Pick a time')}
        inputMode="text" autoComplete="off" spellCheck={false} aria-haspopup="dialog" aria-expanded={!!open} aria-invalid={d.bad || undefined}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => { d.setEditing(true); d.setText(e.target.value) }}
        onClick={() => !open && setOpen('click')}
        onBlur={() => d.editing && commit()}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); commit(); setOpen(false) }
          else if (e.key === 'ArrowDown' && e.altKey) { e.preventDefault(); setOpen('key') }
          else if (e.key === 'ArrowUp') { e.preventDefault(); step(1) }
          else if (e.key === 'ArrowDown') { e.preventDefault(); step(-1) }
          else if (e.key === 'Escape' && open) { e.preventDefault(); e.stopPropagation(); setOpen(false) }
          else if (e.key === 'Tab') setOpen(false)
        }} />
      {optional && value && !disabled && <button type="button" className="fld-x" aria-label="Clear time" onClick={() => onChange(undefined)}><LineIcon name="close" size={14} /></button>}
      <button type="button" className="fld-btn" disabled={disabled} aria-label="Choose time" tabIndex={-1} onClick={() => setOpen(open ? false : 'key')}><LineIcon name="clock" size={17} /></button>
      {open && <Popover anchor={box} label={label ?? 'Choose time'} onClose={close} focusInside={open === 'key'}>
        <TimePanel value={value} optional={optional} onPick={(v, done) => { d.setEditing(false); onChange(v); if (done) close(true) }} />
      </Popover>}
    </div>
  )
}

function TimePanel({ value, optional, onPick }: { value?: string; optional?: boolean; onPick: (v: string | undefined, done: boolean) => void }) {
  const cur = value ? hmToMin(value) : undefined
  const h24 = cur !== undefined ? Math.floor(cur / 60) : undefined
  const min = cur !== undefined ? cur % 60 : undefined
  const pm = h24 !== undefined ? h24 >= 12 : false
  const h12 = h24 !== undefined ? ((h24 + 11) % 12) + 1 : undefined
  const make = (h: number, m: number, isPm: boolean) => `${pad((h % 12) + (isPm ? 12 : 0))}:${pad(m)}`
  // with no time yet, 7 to 11 read as morning and 12 to 6 as afternoon
  const guessPm = (h: number) => (value ? pm : h === 12 || h <= 6)
  const minGrid = useRef<HTMLDivElement>(null)
  // after an hour is picked, move on to the minutes (helps keyboard and screen reader users)
  const toMinutes = () => setTimeout(() => minGrid.current?.querySelector<HTMLElement>('button.on, button')?.focus(), 0)
  return (
    <div className="tp">
      <div className="fld-head"><b>{value ? formatTime(value) : 'No time'}</b>
        <div className="seg-2" role="group" aria-label="AM or PM">
          <button type="button" aria-pressed={!!value && !pm} className={value && !pm ? 'on' : ''} onClick={() => onPick(make(h12 ?? 9, min ?? 0, false), false)}>AM</button>
          <button type="button" aria-pressed={!!value && pm} className={value && pm ? 'on' : ''} onClick={() => onPick(make(h12 ?? 6, min ?? 0, true), false)}>PM</button>
        </div>
      </div>
      <div className="fld-label">Hour</div>
      <div className="tp-grid" data-cols="6" role="group" aria-label="Hour">
        {HOURS.map((h) => <button type="button" key={h} className={h === h12 ? 'on' : ''} data-current={h === h12 || undefined} aria-pressed={h === h12}
          onClick={() => { onPick(make(h, min ?? 0, guessPm(h)), false); toMinutes() }}>{h}</button>)}
      </div>
      <div className="fld-label">Minute</div>
      <div className="tp-grid" data-cols="6" role="group" aria-label="Minute" ref={minGrid}>
        {MINUTES.map((m) => <button type="button" key={m} className={m === min ? 'on' : ''} aria-pressed={m === min}
          onClick={() => onPick(make(h12 ?? 9, m, value ? pm : false), true)}>:{pad(m)}</button>)}
      </div>
      <div className="fld-foot">
        {optional && <button type="button" className="btn ghost sm" onClick={() => onPick(undefined, true)}>No time</button>}
        <span className="spacer" />
        <button type="button" className="btn primary sm" onClick={() => onPick(value, true)}>Done</button>
      </div>
    </div>
  )
}

// ---------- duration ----------

const PRESETS = [15, 30, 45, 60, 90, 120, 180, 240]

/**
 * A length of time in minutes. Type "45", "1h30" or "1.5h", use the - and + buttons
 * (or Up/Down), or open the panel for common lengths. With `start`, shows when it ends.
 */
export function DurationInput({ value, onChange, placeholder, start, min = 5, max = 1440, disabled, label, presets = PRESETS }: {
  value?: number; onChange: (v: number | undefined) => void; placeholder?: number; start?: string; min?: number; max?: number; disabled?: boolean; label?: string; presets?: number[]
}) {
  const box = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState<false | 'click' | 'key'>(false)
  const d = useDraft(formatDuration(value))
  const clamp = (n: number) => Math.max(min, Math.min(max, n))
  const eff = value ?? placeholder

  const commit = () => {
    d.setEditing(false)
    const t = d.text.trim()
    if (!t) { onChange(undefined); return }
    const v = parseDurationText(t)
    if (v !== null && v > 0) { d.setBad(false); onChange(clamp(v)) }
    else { d.setBad(true); setTimeout(() => d.setBad(false), 1400) }
  }
  const step = (dir: number) => {
    const base = parseDurationText(d.text) ?? eff ?? 30
    const s = (dir > 0 ? base : base - 1) < 30 ? 5 : 15
    d.setEditing(false)
    onChange(clamp(dir > 0 ? Math.floor(base / s) * s + s : Math.ceil(base / s) * s - s))
  }
  const close = (refocus?: boolean) => { setOpen(false); if (refocus) input.current?.focus() }

  return (
    <div className={`fld ${d.bad ? 'bad' : ''} ${disabled ? 'off' : ''}`} ref={box}>
      <input ref={input} value={d.text} disabled={disabled} readOnly={coarse()} aria-label={label} placeholder={placeholder ? formatDuration(placeholder) : 'Length'}
        autoComplete="off" spellCheck={false} aria-haspopup="dialog" aria-expanded={!!open} aria-invalid={d.bad || undefined}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => { d.setEditing(true); d.setText(e.target.value) }}
        onClick={() => !open && setOpen('click')}
        onBlur={() => d.editing && commit()}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); commit(); setOpen(false) }
          else if (e.key === 'ArrowDown' && e.altKey) { e.preventDefault(); setOpen('key') }
          else if (e.key === 'ArrowUp') { e.preventDefault(); step(1) }
          else if (e.key === 'ArrowDown') { e.preventDefault(); step(-1) }
          else if (e.key === 'Escape' && open) { e.preventDefault(); e.stopPropagation(); setOpen(false) }
          else if (e.key === 'Tab') setOpen(false)
        }} />
      <button type="button" className="fld-step" disabled={disabled || (eff ?? 0) <= min} aria-label="Shorter" onClick={() => step(-1)}><LineIcon name="minus" size={16} /></button>
      <button type="button" className="fld-step" disabled={disabled || (eff ?? 0) >= max} aria-label="Longer" onClick={() => step(1)}><LineIcon name="plus" size={16} /></button>
      {open && <Popover anchor={box} label={label ?? 'Choose length'} onClose={close} focusInside={open === 'key'}>
        <div className="fld-head"><b>{eff ? formatDuration(eff) : 'No length'}</b>{start && eff ? <span className="muted">Ends {formatTime(minToHm(hmToMin(start) + eff))}</span> : null}</div>
        <div className="dp-chips" data-cols="4" role="group" aria-label="Common lengths">
          {presets.filter((p) => p >= min && p <= max).map((p) => <button type="button" key={p} className={p === value ? 'on' : ''} data-current={p === value || undefined} aria-pressed={p === value}
            onClick={() => { d.setEditing(false); onChange(p); close(true) }}>{shortDuration(p)}</button>)}
        </div>
        <p className="fld-tip">Or type it, like 1h 30m or 90</p>
      </Popover>}
    </div>
  )
}

// ---------- small whole numbers ----------

/** A number with - and + buttons, an optional unit after it, and limits. */
export function NumberInput({ value, onChange, min = 0, max = 9999, step = 1, unit, label, placeholder, optional, className = '', disabled }: {
  value?: number; onChange: (v: number | undefined) => void; min?: number; max?: number; step?: number; unit?: string; label?: string; placeholder?: string; optional?: boolean; className?: string; disabled?: boolean
}) {
  const d = useDraft(value === undefined ? '' : String(value))
  const clamp = (n: number) => Math.max(min, Math.min(max, Math.round(n * 100) / 100))
  const read = (s: string) => { const n = Number(s.trim().replace(',', '.')); return s.trim() === '' || Number.isNaN(n) ? undefined : n }
  const commit = () => {
    d.setEditing(false)
    const n = read(d.text)
    if (n === undefined) { onChange(optional ? undefined : value ?? min); return }
    onChange(clamp(n))
  }
  const bump = (dir: number) => { d.setEditing(false); onChange(clamp((read(d.text) ?? value ?? (dir > 0 ? min - step : min + step)) + dir * step)) }
  const dec = step % 1 !== 0 || min < 0
  return (
    <div className={`fld num ${disabled ? 'off' : ''} ${className}`}>
      <input value={d.text} aria-label={label} placeholder={placeholder} disabled={disabled} inputMode={dec ? 'decimal' : 'numeric'} autoComplete="off"
        role="spinbutton" aria-valuenow={value} aria-valuemin={min} aria-valuemax={max}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => {
          d.setEditing(true); d.setText(e.target.value)
          const n = read(e.target.value)
          if (n !== undefined && n >= min && n <= max) onChange(n)
        }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp') { e.preventDefault(); bump(1) }
          else if (e.key === 'ArrowDown') { e.preventDefault(); bump(-1) }
          else if (e.key === 'Enter') commit()
        }} />
      {unit && <span className="fld-unit" aria-hidden="true">{unit}</span>}
      <button type="button" className="fld-step" tabIndex={-1} disabled={disabled || (value ?? min) <= min} aria-label="Less" onClick={() => bump(-1)}><LineIcon name="minus" size={16} /></button>
      <button type="button" className="fld-step" tabIndex={-1} disabled={disabled || (value ?? min) >= max} aria-label="More" onClick={() => bump(1)}><LineIcon name="plus" size={16} /></button>
    </div>
  )
}

// ---------- dates ----------

const WEEK = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/**
 * A calendar date ("YYYY-MM-DD"). Type "16/12", "16 dec", "tomorrow" or "fri", or open
 * the panel for quick picks and a month grid. `past` suits "done on" fields: quick
 * picks look back and a day with no year means the last one.
 */
export function DateInput({ value, onChange, optional, min, max, past, disabled, label, placeholder }: {
  value?: string; onChange: (v: string | undefined) => void; optional?: boolean; min?: string; max?: string; past?: boolean; disabled?: boolean; label?: string; placeholder?: string
}) {
  const box = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState<false | 'click' | 'key'>(false)
  const year = new Date().getFullYear()
  const d = useDraft(formatDate(value, year))
  const inRange = (v: string) => (!min || v >= min) && (!max || v <= max)

  const commit = () => {
    d.setEditing(false)
    const t = d.text.trim()
    if (!t) { if (optional) onChange(undefined); return }
    const v = parseDateText(t, today(), past)
    if (v && inRange(v)) { d.setBad(false); if (v !== value) onChange(v) }
    else { d.setBad(true); setTimeout(() => d.setBad(false), 1400) }
  }
  const step = (n: number) => {
    const base = parseDateText(d.text, today(), past) ?? value ?? today()
    const v = addDaysIso(base, n)
    d.setEditing(false)
    if (inRange(v)) onChange(v)
  }
  const close = (refocus?: boolean) => { setOpen(false); if (refocus) input.current?.focus() }

  return (
    <div className={`fld ${d.bad ? 'bad' : ''} ${disabled ? 'off' : ''}`} ref={box}>
      <input ref={input} value={d.text} disabled={disabled} readOnly={coarse()} aria-label={label} placeholder={placeholder ?? (optional ? 'No date' : 'Pick a date')}
        autoComplete="off" spellCheck={false} aria-haspopup="dialog" aria-expanded={!!open} aria-invalid={d.bad || undefined}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => { d.setEditing(true); d.setText(e.target.value) }}
        onClick={() => !open && setOpen('click')}
        onBlur={() => d.editing && commit()}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); commit(); setOpen(false) }
          else if (e.key === 'ArrowDown' && e.altKey) { e.preventDefault(); setOpen('key') }
          else if (e.key === 'ArrowUp') { e.preventDefault(); step(1) }
          else if (e.key === 'ArrowDown') { e.preventDefault(); step(-1) }
          else if (e.key === 'Escape' && open) { e.preventDefault(); e.stopPropagation(); setOpen(false) }
          else if (e.key === 'Tab') setOpen(false)
        }} />
      {optional && value && !disabled && <button type="button" className="fld-x" aria-label="Clear date" onClick={() => onChange(undefined)}><LineIcon name="close" size={14} /></button>}
      <button type="button" className="fld-btn" disabled={disabled} aria-label="Choose date" tabIndex={-1} onClick={() => setOpen(open ? false : 'key')}><LineIcon name="calendar" size={17} /></button>
      {open && <Popover anchor={box} label={label ?? 'Choose date'} onClose={close} focusInside={open === 'key'} className="dp">
        <DatePanel value={value} min={min} max={max} past={past} optional={optional} onPick={(v) => { d.setEditing(false); onChange(v); close(true) }} />
      </Popover>}
    </div>
  )
}

function DatePanel({ value, min, max, past, optional, onPick }: { value?: string; min?: string; max?: string; past?: boolean; optional?: boolean; onPick: (v: string | undefined) => void }) {
  const t = today()
  const start = dateOf(value ?? (max && t > max ? max : min && t < min ? min : t))
  const [ym, setYm] = useState({ y: start.getFullYear(), m: start.getMonth() })
  const [focusDay, setFocusDay] = useState(isoOf(start))
  const grid = useRef<HTMLDivElement>(null)
  const ok = (v: string) => (!min || v >= min) && (!max || v <= max)
  const days = monthGrid(ym.y, ym.m)
  const shift = (n: number) => setYm(({ y, m }) => { const x = new Date(y, m + n, 1); return { y: x.getFullYear(), m: x.getMonth() } })

  const quick: [string, string][] = past
    ? [['Today', t], ['Yesterday', addDaysIso(t, -1)], ['A week ago', addDaysIso(t, -7)]]
    : [['Today', t], ['Tomorrow', addDaysIso(t, 1)], ['Next week', addDaysIso(t, 7)], ['In a month', (() => { const x = dateOf(t); x.setMonth(x.getMonth() + 1); return isoOf(x) })()]]

  const moveFocus = (iso: string) => {
    const x = dateOf(iso)
    setFocusDay(iso)
    if (x.getFullYear() !== ym.y || x.getMonth() !== ym.m) setYm({ y: x.getFullYear(), m: x.getMonth() })
  }
  useEffect(() => {
    if (grid.current?.contains(document.activeElement)) grid.current.querySelector<HTMLElement>(`[data-iso="${focusDay}"]`)?.focus()
  }, [focusDay, ym])

  const onKey = (e: React.KeyboardEvent) => {
    const k: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }
    if (k[e.key]) { e.preventDefault(); e.stopPropagation(); moveFocus(addDaysIso(focusDay, k[e.key])) }
    else if (e.key === 'PageUp' || e.key === 'PageDown') {
      e.preventDefault(); e.stopPropagation()
      const x = dateOf(focusDay); x.setMonth(x.getMonth() + (e.key === 'PageUp' ? -1 : 1)); moveFocus(isoOf(x))
    }
  }

  return (
    <div>
      <div className="dp-chips quick" data-cols="4" role="group" aria-label="Quick picks">
        {quick.filter(([, v]) => ok(v)).map(([l, v]) => <button type="button" key={l} className={v === value ? 'on' : ''} onClick={() => onPick(v)}>{l}</button>)}
      </div>
      <div className="dp-head">
        <button type="button" className="icon-btn" aria-label="Previous month" onClick={() => shift(-1)}><LineIcon name="chevLeft" size={18} /></button>
        <b aria-live="polite">{MONTH_NAMES[ym.m]} {ym.y}</b>
        <button type="button" className="icon-btn" aria-label="Next month" onClick={() => shift(1)}><LineIcon name="chevRight" size={18} /></button>
      </div>
      <div className="dp-grid" role="grid" aria-label={`${MONTH_NAMES[ym.m]} ${ym.y}`} ref={grid} onKeyDown={onKey}>
        {WEEK.map((w) => <span key={w} className="dp-wd" aria-hidden="true">{w}</span>)}
        {days.map((iso) => {
          const x = dateOf(iso)
          const other = x.getMonth() !== ym.m
          const cls = [iso === value && 'on', iso === t && 'today', other && 'other'].filter(Boolean).join(' ')
          return <button type="button" key={iso} data-iso={iso} className={cls} disabled={!ok(iso)} tabIndex={iso === focusDay ? 0 : -1}
            data-current={iso === focusDay || undefined} aria-pressed={iso === value} aria-label={formatDate(iso)}
            onClick={() => onPick(iso)}>{x.getDate()}</button>
        })}
      </div>
      {optional && <div className="fld-foot"><button type="button" className="btn ghost sm" onClick={() => onPick(undefined)}>No date</button></div>}
    </div>
  )
}

/** A date and a time side by side, stored as "YYYY-MM-DDTHH:mm" (or just the date). */
export function DateTimeInput({ value, onChange, optional, label, defaultTime = '23:59' }: {
  value?: string; onChange: (v: string | undefined) => void; optional?: boolean; label?: string; defaultTime?: string
}) {
  const date = value?.slice(0, 10)
  const time = value && value.length > 10 ? value.slice(11, 16) : undefined
  return (
    <div className={date ? 'fld-pair' : undefined}>
      <DateInput value={date} optional={optional} label={label ? `${label} date` : 'Date'} onChange={(d) => onChange(d ? `${d}T${time ?? defaultTime}` : undefined)} />
      {date && <TimeInput value={time ?? defaultTime} label={label ? `${label} time` : 'Time'} placeholder="Time" onChange={(t) => onChange(`${date}T${t ?? defaultTime}`)} />}
    </div>
  )
}

// ---------- money and readings ----------

/**
 * An amount with its currency symbol in front (or a unit after it). Groups digits
 * the Indian way for rupees, and reads "45k", "1.2 lakh" and "2 cr".
 */
export function AmountInput({ value, onChange, currency, unit, label, placeholder, big, autoFocus, className = '' }: {
  value?: number; onChange: (v: number | undefined) => void; currency?: string; unit?: string; label?: string; placeholder?: string; big?: boolean; autoFocus?: boolean; className?: string
}) {
  const d = useDraft(groupAmount(value, currency))
  const parsed = d.editing ? parseAmountText(d.text) : undefined
  const words = d.editing && /[a-z]/i.test(d.text) && typeof parsed === 'number'
  return (
    <div className={`fld amt ${big ? 'big' : ''} ${d.bad ? 'bad' : ''} ${className}`}>
      {currency && <span className="fld-unit pre" aria-hidden="true">{currencySymbol(currency)}</span>}
      <input value={d.text} aria-label={label} placeholder={placeholder ?? '0'} inputMode="decimal" autoComplete="off" autoFocus={autoFocus} aria-invalid={d.bad || undefined}
        onChange={(e) => {
          d.setEditing(true); d.setText(e.target.value)
          const v = parseAmountText(e.target.value)
          d.setBad(v === null)
          if (v !== null) onChange(v)
        }}
        onBlur={() => { d.setEditing(false); d.setBad(false) }} />
      {words && <span className="fld-unit" aria-live="polite">= {groupAmount(parsed as number, currency)}</span>}
      {unit && <span className="fld-unit" aria-hidden="true">{unit}</span>}
    </div>
  )
}

/** A plain button that opens the date panel, for "Pick date" style actions. */
export function DateButton({ children, onPick, min, max, past, className = 'btn ghost sm', label = 'Pick a date' }: {
  children: ReactNode; onPick: (v: string) => void; min?: string; max?: string; past?: boolean; className?: string; label?: string
}) {
  const btn = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" ref={btn} className={className} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)}>{children}</button>
      {open && <Popover anchor={btn} label={label} focusInside onClose={(r) => { setOpen(false); if (r) btn.current?.focus() }} className="dp">
        <DatePanel min={min} max={max} past={past} onPick={(v) => { setOpen(false); btn.current?.focus(); if (v) onPick(v) }} />
      </Popover>}
    </>
  )
}
