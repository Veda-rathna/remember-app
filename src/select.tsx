import { useRef, useState, type ReactNode } from 'react'
import { LineIcon } from './ui'
import { Popover } from './popover'

// ---------- choice list (instead of the browser's <select>) ----------

interface Opt { value: string; label: string; disabled?: boolean }
type AnyEl = { type?: unknown; props?: { children?: ReactNode; value?: unknown; disabled?: boolean } }
const textOf = (c: ReactNode): string =>
  Array.isArray(c) ? c.map(textOf).join('') : c == null || typeof c === 'boolean' ? '' : typeof c === 'object' ? textOf((c as AnyEl).props?.children) : String(c)
function readOptions(children: ReactNode): Opt[] {
  const out: Opt[] = []
  const walk = (c: ReactNode) => {
    if (Array.isArray(c)) { c.forEach(walk); return }
    if (!c || typeof c !== 'object') return
    const el = c as AnyEl
    if (el.type === 'option') {
      const label = textOf(el.props?.children)
      out.push({ value: el.props?.value !== undefined ? String(el.props.value) : label, label, disabled: !!el.props?.disabled })
    } else if (el.props?.children) walk(el.props.children) // fragments
  }
  walk(children)
  return out
}

/**
 * Drop-in for <select>: takes the same <option> children and calls onChange with
 * { target: { value } }, so existing handlers keep working. Opens the app's own list
 * (a popover, or a bottom sheet on phones) instead of the browser's menu.
 * Keyboard: Up/Down change the choice, Enter, Space or Alt+Down open the list,
 * and typing a letter jumps to the next choice that starts with it.
 */
export function Select({ value, onChange, children, className = '', disabled, id, 'aria-label': ariaLabel }: {
  value?: string | number; onChange: (e: { target: { value: string } }) => void; children: ReactNode
  className?: string; disabled?: boolean; id?: string; 'aria-label'?: string
}) {
  const opts = readOptions(children)
  const btn = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState<false | 'click' | 'key'>(false)
  const v = String(value ?? '')
  const cur = opts.find((o) => o.value === v) ?? opts[0]
  const pick = (nv: string) => { if (nv !== v) onChange({ target: { value: nv } }) }
  const enabled = opts.filter((o) => !o.disabled)
  const move = (d: number | 'first' | 'last') => {
    const i = enabled.findIndex((o) => o.value === cur?.value)
    const n = d === 'first' ? enabled[0] : d === 'last' ? enabled[enabled.length - 1] : enabled[Math.max(0, Math.min(enabled.length - 1, i + d))]
    if (n) pick(n.value)
  }
  const jump = (ch: string, from: string | undefined) => {
    const i = enabled.findIndex((o) => o.value === from)
    for (let k = 1; k <= enabled.length; k++) {
      const o = enabled[(i + k) % enabled.length]
      if (o.label.trim().toLowerCase().startsWith(ch)) return o
    }
  }
  const close = (refocus?: boolean) => { setOpen(false); if (refocus) btn.current?.focus() }
  const listId = id ? `${id}-list` : undefined
  return (
    <>
      <button ref={btn} type="button" id={id} role="combobox" className={`sel ${className}`} disabled={disabled} aria-haspopup="listbox" aria-expanded={!!open} aria-controls={open ? listId : undefined} aria-label={ariaLabel}
        onClick={() => setOpen(open ? false : 'click')}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ' || (e.key === 'ArrowDown' && e.altKey)) { e.preventDefault(); setOpen('key') }
          else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { e.preventDefault(); move(1) }
          else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { e.preventDefault(); move(-1) }
          else if (e.key === 'Home') { e.preventDefault(); move('first') }
          else if (e.key === 'End') { e.preventDefault(); move('last') }
          else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { const o = jump(e.key.toLowerCase(), cur?.value); if (o) pick(o.value) }
        }}>
        <span className="sel-text">{cur?.label ?? ''}</span>
        <LineIcon name="chevDown" size={16} />
      </button>
      {open && <Popover anchor={btn} label={ariaLabel ?? 'Choose'} onClose={close} focusInside className="sel-pop" matchWidth>
        <div role="listbox" id={listId} aria-label={ariaLabel} data-cols="1" className="sel-list"
          onKeyDown={(e) => {
            if (e.key === 'Home' || e.key === 'End') {
              e.preventDefault()
              const b = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('button:not([disabled])')]
              b[e.key === 'Home' ? 0 : b.length - 1]?.focus()
            } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && e.key !== ' ') {
              const o = jump(e.key.toLowerCase(), (document.activeElement as HTMLElement | null)?.dataset.value)
              if (o) e.currentTarget.querySelector<HTMLElement>(`[data-value="${CSS.escape(o.value)}"]`)?.focus()
            }
          }}>
          {opts.map((o) => {
            const on = o.value === cur?.value
            return (
              <button key={o.value} type="button" role="option" aria-selected={on} data-value={o.value} data-current={on || undefined} disabled={o.disabled} className={on ? 'on' : ''}
                onClick={() => { pick(o.value); close(true) }}>
                <span>{o.label}</span>{on && <LineIcon name="check" size={16} />}
              </button>
            )
          })}
        </div>
      </Popover>}
    </>
  )
}

