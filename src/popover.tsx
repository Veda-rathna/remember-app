// Floating panel used by the app's own pickers and choice lists.
import type React from 'react'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { appZoom, Layer, LineIcon, useExitAnimation, type LineName } from './ui'

export const isPhone = () => window.innerWidth < 600
export const coarse = () => !!window.matchMedia?.('(pointer: coarse)').matches && isPhone()

// ---------- shared popover ----------

/**
 * Floating panel under (or above) the anchor; a bottom sheet on phones.
 * Escape closes it, Tab stays inside it, and arrow keys move between buttons
 * of any element marked with data-cols.
 */
export function Popover({ anchor, onClose, label, children, focusInside, className = '', matchWidth }: {
  anchor: React.RefObject<HTMLElement | null>; onClose: (refocus?: boolean) => void; label: string; children: ReactNode; focusInside: boolean; className?: string
  /** at least as wide as the anchor */
  matchWidth?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  const outer = useRef<HTMLDivElement>(null)
  useExitAnimation(outer)
  const sheet = isPhone()
  const [pos, setPos] = useState<React.CSSProperties>({ left: -9999, top: 0 })
  const close = useRef(onClose)
  close.current = onClose

  useLayoutEffect(() => {
    if (sheet) { setPos({}); return }
    const place = () => {
      const a = anchor.current, p = ref.current
      if (!a || !p) return
      // the panel carries the same CSS zoom as the app on very large screens (tokens.css):
      // measure in screen px, then hand left/top back in the panel's own px
      const z = appZoom()
      const r = a.getBoundingClientRect()
      if (matchWidth) p.style.minWidth = `${Math.round(r.width / z)}px`
      const pr = p.getBoundingClientRect()
      const w = Math.max(pr.width, 0), h = pr.height
      const vw = window.innerWidth, vh = window.innerHeight
      let left = Math.min(r.left, vw - w - 8)
      left = Math.max(8, left)
      const below = r.bottom + 6, above = r.top - 6 - h
      const top = below + h <= vh - 8 || above < 8 ? Math.max(8, Math.min(below, vh - h - 8)) : above
      setPos({ left: left / z, top: top / z, ...(matchWidth ? { minWidth: Math.round(r.width / z) } : {}) })
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true) }
  }, [anchor, sheet, matchWidth])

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
    <div ref={(el) => { ref.current = el; if (!sheet) outer.current = el }} className={`fld-pop ${sheet ? 'fld-sheet' : ''} ${className}`} style={pos} role="dialog" aria-label={label} onKeyDown={onKey}>
      {sheet && <div className="fld-grab" aria-hidden="true" />}
      {children}
    </div>
  )
  return (
    <Layer>
      {sheet ? <div className="fld-back" ref={outer} onPointerDown={(e) => { if (e.target === e.currentTarget) { e.preventDefault(); close.current(false) } }}>{panel}</div> : panel}
    </Layer>
  )
}


// ---------- "more" menu (the row/toolbar ⋯ button) ----------

export interface MoreItem { label: string; icon?: LineName; onClick: () => void; danger?: boolean; hidden?: boolean }

/**
 * A 40px round ⋯ button that opens a short menu of actions (a bottom sheet on phones).
 * Clicks inside never reach the row underneath. Escape closes it and returns focus to the button.
 */
export function MoreMenu({ label, items, className = '' }: { label: string; items: MoreItem[]; className?: string }) {
  const [open, setOpen] = useState(false)
  const btn = useRef<HTMLButtonElement>(null)
  const shown = items.filter((x) => !x.hidden)
  if (!shown.length) return null
  return (
    <>
      <button ref={btn} type="button" className={`icon-btn more-btn ${className}`} aria-label={label} title={label} aria-haspopup="menu" aria-expanded={open}
        onClick={(e) => { e.stopPropagation(); setOpen((o) => !o) }}>
        <LineIcon name="dots" size={20} />
      </button>
      {open && (
        <Popover anchor={btn} label={label} focusInside className="menu-pop" onClose={(refocus) => { setOpen(false); if (refocus) btn.current?.focus() }}>
          <div className="menu" role="menu" aria-label={label} data-cols="1" onClick={(e) => e.stopPropagation()}>
            {shown.map((x, i) => (
              <button key={i} type="button" role="menuitem" className={x.danger ? 'menu-item danger' : 'menu-item'}
                onClick={() => { setOpen(false); btn.current?.focus({ preventScroll: true }); x.onClick() }}>
                {x.icon && <LineIcon name={x.icon} size={18} />}<span className="menu-l">{x.label}</span>
              </button>
            ))}
          </div>
        </Popover>
      )}
    </>
  )
}
