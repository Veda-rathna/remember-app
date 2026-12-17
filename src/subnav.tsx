// One row of section tabs that never scrolls sideways: the first few show as tabs and the
// rest sit behind a final "More" tab that opens a menu (a bottom sheet on phones).
import type React from 'react'
import { useRef, useState } from 'react'
import { LineIcon, useMedia } from './ui'
import { Popover } from './popover'

/** [value, label, optional count badge] */
export type SubNavItem<T extends string> = readonly [T, string] | readonly [T, string, number | undefined]

export interface SubNavShow { phone: number; tablet: number; wide: number }

export function SubNav<T extends string>({ items, value, onChange, label, show, className = '' }: {
  items: readonly SubNavItem<T>[]; value: T; onChange: (v: T) => void; label: string
  /** how many tabs show before "More": phones (<600), tablets (600-1199), wide (1200+) */
  show?: Partial<SubNavShow>; className?: string
}) {
  const tablet = useMedia('(min-width: 600px)')
  const wide = useMedia('(min-width: 1200px)')
  const [open, setOpen] = useState(false)
  const moreRef = useRef<HTMLButtonElement>(null)
  const all = items.length
  let n = wide ? (show?.wide ?? all) : tablet ? (show?.tablet ?? 5) : (show?.phone ?? 3)
  if (n >= all - 1) n = all // no "More" for a single leftover item
  const shown = items.slice(0, n), rest = items.slice(n)
  const activeHidden = rest.find((x) => x[0] === value)

  const onKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return
    const tabs = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('[role=tab]')]
    const i = tabs.indexOf(document.activeElement as HTMLButtonElement)
    if (i < 0) return
    e.preventDefault()
    const j = e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : (i + (e.key === 'ArrowLeft' ? -1 : 1) + tabs.length) % tabs.length
    tabs[j].focus()
  }
  const badge = (c: number | undefined) => (c && c > 0 ? <span className="inb-count">{c}</span> : null)

  return (
    <div className={`tabs subnav ${className}`} role="tablist" aria-label={label} data-items={JSON.stringify(items.map((x) => x[0]))} onKeyDown={onKey}>
      {shown.map(([v, l, c]) => (
        <button key={v} type="button" role="tab" data-v={v} aria-selected={value === v} tabIndex={value === v ? 0 : -1}
          className={value === v ? 'tab on' : 'tab'} onClick={() => onChange(v)}>
          <span className="subnav-l">{l}</span>{badge(c)}
        </button>
      ))}
      {rest.length > 0 && (
        <button ref={moreRef} type="button" role="tab" aria-haspopup="menu" aria-expanded={open} aria-selected={!!activeHidden} tabIndex={activeHidden ? 0 : -1}
          aria-label={activeHidden ? `${activeHidden[1]}, more sections` : 'More sections'}
          className={activeHidden ? 'tab subnav-more on' : 'tab subnav-more'} onClick={() => setOpen((o) => !o)}>
          <span className="subnav-l">{activeHidden ? activeHidden[1] : 'More'}</span><LineIcon name="chevDown" size={16} />
        </button>
      )}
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
