// Section tabs that never scroll sideways and never cut a label short: one line on tablets and desktops,
// up to two lines on phones. As many tabs as fit show in full, and the rest sit behind a final "More" tab
// that opens a menu (a bottom sheet on phones). The active section is always one of the visible tabs: when
// it would fall behind More, it takes the last visible slot and the tab it displaces moves into the menu.
// What fits is measured: every tab is rendered once in an invisible row, and the tabs are packed greedily
// into the allowed lines, with the last line keeping room for More when anything is left over.
import type React from 'react'
import { useLayoutEffect, useRef, useState } from 'react'
import { LineIcon, useMedia } from './ui'
import { Popover } from './popover'

/** [value, label, optional count badge] */
export type SubNavItem<T extends string> = readonly [T, string] | readonly [T, string, number | undefined]

export interface SubNavShow { phone: number; tablet: number; wide: number }

export function SubNav<T extends string>({ items, value, onChange, label, show, className = '' }: {
  items: readonly SubNavItem<T>[]; value: T; onChange: (v: T) => void; label: string
  /** the most tabs that show before "More" on tablets (600-1199) and wide (1200+); phones show all that fit in two lines. Fewer show when they do not fit. */
  show?: Partial<SubNavShow>; className?: string
}) {
  const tablet = useMedia('(min-width: 600px)')
  const wide = useMedia('(min-width: 1200px)')
  const rows = 1
  const [open, setOpen] = useState(false)
  const rowRef = useRef<HTMLDivElement>(null)
  const measureRef = useRef<HTMLDivElement>(null)
  const moreRef = useRef<HTMLButtonElement>(null)
  const all = items.length
  // phones have two lines, so they show everything that fits (show.phone is kept for callers but no longer caps)
  const cap = Math.min(all, wide ? (show?.wide ?? all) : tablet ? (show?.tablet ?? all) : (show?.phone ?? all))
  const [fit, setFit] = useState(cap)
  const key = items.map((x) => `${x[0]}:${x[1]}:${x[2] ?? ''}`).join('|')

  useLayoutEffect(() => {
    const row = rowRef.current, m = measureRef.current
    if (!row || !m) return
    const measure = () => {
      const avail = row.clientWidth
      if (!avail) return
      // rects include CSS zoom (big screens) and clientWidth does not: measure in the row's own units
      const scale = row.getBoundingClientRect().width / row.offsetWidth || 1
      const kids = [...m.children] as HTMLElement[]
      const w = (k: HTMLElement) => k.getBoundingClientRect().width / scale
      const tabW = kids.slice(0, all).map(w)
      const moreW = kids[all] ? w(kids[all]) : 0
      const gap = parseFloat(getComputedStyle(row).columnGap) || 0
      const activeIdx = items.findIndex((x) => x[0] === value)
      // do these widths (in order) fit in `rows` lines, wrapping like flex-wrap does?
      const fits = (ws: number[]) => {
        let line = 1, used = 0
        for (const x of ws) {
          const need = used ? used + gap + x : x
          if (need <= avail + 0.5) { used = need; continue }
          if (++line > rows || x > avail + 0.5) return false
          used = x
        }
        return true
      }
      let n: number
      if (cap >= all - 1 && fits(tabW)) n = all
      else {
        for (n = Math.min(cap, all - 1); n > 1; n--) {
          const ws = tabW.slice(0, n)
          if (activeIdx >= n) ws[n - 1] = tabW[activeIdx]
          if (fits([...ws, moreW])) break
        }
        n = Math.max(1, n)
      }
      setFit((f) => (f === n ? f : n))
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(row)
    void document.fonts?.ready.then(measure)
    return () => ro.disconnect()
  }, [key, value, cap, all, rows]) // eslint-disable-line react-hooks/exhaustive-deps

  let n = Math.min(fit, cap)
  if (n >= all - 1 && fit >= all) n = all // no "More" for a single leftover item
  let shown = items.slice(0, n), rest = items.slice(n)
  const hidden = rest.find((x) => x[0] === value)
  if (hidden && n > 0) {
    // the active section takes the last visible slot; the tab it displaces leads the menu
    rest = [shown[n - 1], ...rest.filter((x) => x !== hidden)]
    shown = [...shown.slice(0, n - 1), hidden]
  }

  const onKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return
    const tabs = [...e.currentTarget.querySelectorAll<HTMLButtonElement>(':scope > [role=tab]')]
    const i = tabs.indexOf(document.activeElement as HTMLButtonElement)
    if (i < 0) return
    e.preventDefault()
    const j = e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : (i + (e.key === 'ArrowLeft' ? -1 : 1) + tabs.length) % tabs.length
    tabs[j].focus()
  }
  const badge = (c: number | undefined) => (c && c > 0 ? <span className="inb-count">{c}</span> : null)

  return (
    <div ref={rowRef} className={`tabs subnav ${className}`} role="tablist" aria-label={label} data-items={JSON.stringify(items.map((x) => x[0]))} onKeyDown={onKey}>
      {shown.map(([v, l, c]) => (
        <button key={v} type="button" role="tab" data-v={v} aria-selected={value === v} tabIndex={value === v ? 0 : -1}
          className={value === v ? 'tab on' : 'tab'} onClick={() => onChange(v)}>
          <span className="subnav-l">{l}</span>{badge(c)}
        </button>
      ))}
      {rest.length > 0 && (
        <button ref={moreRef} type="button" role="tab" aria-haspopup="menu" aria-expanded={open} aria-selected={false} tabIndex={-1}
          aria-label="More sections" className="tab subnav-more" onClick={() => setOpen((o) => !o)}>
          <span className="subnav-l">More</span><LineIcon name="chevDown" size={16} />
        </button>
      )}
      <div ref={measureRef} className="subnav-measure" aria-hidden="true">
        {items.map(([v, l, c]) => <span key={v} className={value === v ? 'tab on' : 'tab'}><span className="subnav-l">{l}</span>{badge(c)}</span>)}
        <span className="tab subnav-more"><span className="subnav-l">More</span><LineIcon name="chevDown" size={16} /></span>
      </div>
      {open && (
        <Popover anchor={moreRef} label={label} focusInside className="menu-pop" onClose={(refocus) => { setOpen(false); if (refocus) moreRef.current?.focus() }}>
          <div className="menu" role="menu" aria-label={label} data-cols="1" onClick={(e) => e.stopPropagation()}>
            {rest.map(([v, l, c]) => (
              <button key={v} type="button" role="menuitemradio" aria-checked={value === v} data-v={v} data-current={value === v ? 'true' : undefined}
                className={value === v ? 'menu-item on' : 'menu-item'} onClick={() => { setOpen(false); onChange(v); moreRef.current?.focus() }}>
                <span className="menu-l">{l}</span>{badge(c)}
              </button>
            ))}
          </div>
        </Popover>
      )}
    </div>
  )
}
