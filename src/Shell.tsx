// App shell pieces for the minimal layout: left sidebar, right "Today / Focus" panel,
// and the bottom "now and next" bar with the focus timer controls.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { fmtClock, lengthMs } from './lib/focus'
import { useFocus } from './focusTimer'
import BriefCard from './pages/Brief'
import { Layer, LineIcon, useApp, useDialog, useExitAnimation, useScrollCue, type LineName, type Tab } from './ui'

export const TABS: { id: Tab; label: string; icon: LineName; nav?: false }[] = [
  { id: 'home', label: 'Home', icon: 'home' },
  { id: 'calendar', label: 'Calendar', icon: 'calendar' },
  { id: 'tasks', label: 'Tasks', icon: 'tasks' },
  { id: 'track', label: 'Track', icon: 'flame' },
  { id: 'money', label: 'Money', icon: 'money' },
  { id: 'assets', label: 'Assets', icon: 'assets' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
  // opened from the bell in the header, so it has no menu item
  { id: 'notifications', label: 'Notifications', icon: 'bell', nav: false },
]

/* ---------- Left sidebar ---------- */

const NAV_KEY = 'remember.nav'

function MenuIcon() {
  return (
    <svg className="line-icon" width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" aria-hidden>
      <path d="M4 7h16M4 12h16M4 17h16" />
    </svg>
  )
}

export function SideNav({ tab, onPrefetch }: { tab: Tab; onPrefetch: (t: Tab) => void }) {
  const { state, go, open } = useApp()
  const plans = state.plans.filter((p) => !p.paused).slice(0, 6)
  const pct = (id: string) => {
    const mine = state.tasks.filter((t) => t.planId === id && t.status !== 'archived')
    const done = mine.filter((t) => t.status === 'done' || t.history.some((h) => !h.skipped)).length
    return mine.length ? Math.round((done / mine.length) * 100) : 0
  }
  // collapsed = slim icon rail; the hamburger button toggles it and the choice is remembered
  const [collapsed, setCollapsedRaw] = useState(() => { try { const v = localStorage.getItem(NAV_KEY); return v ? v === 'rail' : window.innerWidth < 1200 } catch { return false } })
  const setCollapsed = (v: boolean) => { setCollapsedRaw(v); try { localStorage.setItem(NAV_KEY, v ? 'rail' : 'full') } catch { /* ignore */ } }
  const tip = (label: string) => (collapsed ? { title: label, 'aria-label': label } : {})
  return (
    <nav className={collapsed ? 'side-nav rail' : 'side-nav'} aria-label="Main">
      <div className="side-brand">
        <button className="side-menu" onClick={() => setCollapsed(!collapsed)} aria-expanded={!collapsed}
          aria-label={collapsed ? 'Expand menu' : 'Collapse menu'} title={collapsed ? 'Expand menu' : 'Collapse menu'}><MenuIcon /></button>
        <span className="side-name"><LineIcon name="logo" size={20} /><span>Remember</span></span>
      </div>
      <button className="side-item" onClick={() => open?.({ kind: 'search' })} {...tip('Search (Ctrl K)')}><LineIcon name="search" size={20} /><span className="side-text">Search</span><kbd>Ctrl K</kbd></button>
      <div className="side-group">
        {TABS.filter((t) => t.nav !== false).map((t) => (
          <button key={t.id} className={tab === t.id ? 'side-item on' : 'side-item'} aria-current={tab === t.id ? 'page' : undefined}
            onClick={() => go(t.id)} onPointerEnter={() => onPrefetch(t.id)} {...tip(t.label)}>
            <LineIcon name={t.icon} size={20} /><span className="side-text">{t.label}</span>
          </button>
        ))}
      </div>
      <div className="side-label"><span>Pinned</span></div>
      <div className="side-pins">
        {plans.length === 0 ? (
          <div className="side-empty"><LineIcon name="pin" size={22} /><span>Your plans show up here</span></div>
        ) : plans.map((p) => (
          <button key={p.id} className="side-pin" onClick={() => go('tasks', 'plans')} title={p.name} aria-label={collapsed ? `${p.name}, plan, ${pct(p.id)}% done` : undefined}>
            <span className="pin-art" aria-hidden><LineIcon name="plan" size={16} /></span>
            <span className="pin-text"><b>{p.name}</b><small>Plan · {pct(p.id)}% done</small></span>
          </button>
        ))}
        <button className="side-pin" onClick={() => go('money', 'bills')} {...tip('Bills')}>
          <span className="pin-art" aria-hidden><LineIcon name="receipt" size={16} /></span>
          <span className="pin-text"><b>Bills</b><small>Money · autopay and due dates</small></span>
        </button>
        <button className="side-pin" onClick={() => go('track', 'timer')} {...tip('Focus timer')}>
          <span className="pin-art" aria-hidden><LineIcon name="timer" size={16} /></span>
          <span className="pin-text"><b>Focus timer</b><small>Track · sessions and breaks</small></span>
        </button>
      </div>
    </nav>
  )
}

/* ---------- Phone tab bar ---------- */

/** On narrow phones these stay in the bar; the rest move into the "More" sheet. */
const PHONE_MAIN: Tab[] = ['home', 'calendar', 'tasks', 'money']
const MORE_HINT: Partial<Record<Tab, string>> = {
  track: 'Habits, goals, focus timer and week review',
  assets: 'Bike, car, appliances and renewals',
  settings: 'Account, alerts, categories and backups',
}

export function TabBar({ tab }: { tab: Tab }) {
  const { go } = useApp()
  const [more, setMore] = useState(false)
  const extra = TABS.filter((t) => t.nav !== false && !PHONE_MAIN.includes(t.id))
  const cur = extra.find((t) => t.id === tab)
  const inMore = !!cur
  // right after the tab changes, the current tab shows its name for a moment, then shrinks back to an icon
  const [say, setSay] = useState<Tab | null>(null)
  const first = useRef(true)
  useEffect(() => {
    if (first.current) { first.current = false; return }
    setSay(tab)
    const t = setTimeout(() => setSay(null), 1700)
    return () => clearTimeout(t)
  }, [tab])
  // the bar keeps one width; here each button gets its width and the white bubble slides to the current one
  const nav = useRef<HTMLElement>(null)
  const bubble = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const el = nav.current, bub = bubble.current
    if (!el || !bub) return
    const place = () => {
      const btns = [...el.querySelectorAll<HTMLElement>(':scope > .tb')].filter((b) => getComputedStyle(b).display !== 'none')
      const cs = getComputedStyle(el)
      const inner = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)
      if (inner <= 0 || !btns.length) return
      const gap = parseFloat(cs.columnGap) || 0
      const free = inner - gap * (btns.length - 1)
      const n = btns.length
      const sayI = btns.findIndex((b) => b.classList.contains('say'))
      const widths = btns.map(() => free / n)
      if (sayI >= 0) {
        const label = btns[sayI].querySelector('span')
        const want = 16 + 22 + 8 + (label?.scrollWidth ?? 0) + 18
        const w = Math.min(Math.max(want, free / n), free - (n - 1) * 40)
        btns.forEach((_, i) => { widths[i] = i === sayI ? w : (free - w) / (n - 1) })
      }
      let x = parseFloat(cs.paddingLeft)
      const lefts = widths.map((w) => { const l = x; x += w + gap; return l })
      btns.forEach((b, i) => { b.style.width = `${widths[i]}px` })
      el.classList.add('sized')
      const onI = btns.findIndex((b) => b.classList.contains('on'))
      bub.style.opacity = onI < 0 ? '0' : '1'
      if (onI >= 0) {
        // at rest the bubble is a circle in the middle of its tab; while the name shows it fills the tab
        const bw = onI === sayI ? widths[onI] : Math.min(widths[onI], 52)
        bub.style.transform = `translateX(${lefts[onI] + (widths[onI] - bw) / 2}px)`
        bub.style.width = `${bw}px`
      }
      // no sliding on the first paint, only on changes
      if (!el.classList.contains('ready')) requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('ready')))
    }
    place()
    window.addEventListener('resize', place)
    return () => window.removeEventListener('resize', place)
  }, [tab, say, inMore])
  return (
    <>
      <nav ref={nav} className="tabbar" aria-label="Main">
        <span ref={bubble} className="tb-bubble" aria-hidden />
        {TABS.filter((t) => t.nav !== false).map((t) => (
          <button key={t.id} className={`tb${tab === t.id ? ' on' : ''}${say === t.id ? ' say' : ''}${PHONE_MAIN.includes(t.id) ? '' : ' tb-extra'}`} aria-current={tab === t.id ? 'page' : undefined} onClick={() => go(t.id)}>
            <LineIcon name={t.icon} size={22} /><span>{t.label}</span>
          </button>
        ))}
        <button className={`tb tb-more${inMore ? ' on' : ''}${inMore && say === tab ? ' say' : ''}`} aria-haspopup="dialog" aria-expanded={more} aria-current={inMore ? 'page' : undefined} aria-label={cur ? `${cur.label}, more pages` : 'More'} onClick={() => setMore(true)}>
          {cur ? <><LineIcon name={cur.icon} size={22} /><span>{cur.label}</span></> : <><LineIcon name="more" size={22} /><span>More</span></>}
        </button>
      </nav>
      {more && <MoreSheet tab={tab} items={extra} onPick={(t) => { setMore(false); go(t) }} onClose={() => setMore(false)} />}
    </>
  )
}

function MoreSheet({ tab, items, onPick, onClose }: { tab: Tab; items: typeof TABS; onPick: (t: Tab) => void; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const back = useRef<HTMLDivElement>(null)
  useDialog(ref, onClose)
  useExitAnimation(back)
  const scroll = useRef<HTMLDivElement>(null)
  useScrollCue(scroll)
  return (
    <Layer>
      <div className="backdrop" ref={back} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
        <div className="sheet more-sheet add-sheet" role="dialog" aria-modal="true" aria-label="More pages" ref={ref} tabIndex={-1}>
          <div className="sheet-head"><h2>More</h2><button className="icon-btn" onClick={onClose} aria-label="Close"><LineIcon name="close" size={20} /></button></div>
          <div className="sheet-scroll" ref={scroll}>
            {items.map((t, i) => (
              <button key={t.id} className={tab === t.id ? 'sheet-btn more-item on enter' : 'sheet-btn more-item enter'} style={{ ['--i' as string]: i }} aria-current={tab === t.id ? 'page' : undefined} onClick={() => onPick(t.id)}>
                <LineIcon name={t.icon} size={20} /><span className="sb-t"><b>{t.label}</b><span>{MORE_HINT[t.id]}</span></span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </Layer>
  )
}

/* ---------- Right panel: Today and Focus ---------- */

export function SidePanel({ view, setView, onClose }: { view: 'today' | 'focus'; setView: (v: 'today' | 'focus') => void; onClose: () => void }) {
  const body = (
    <aside className="side-panel" aria-label="Today and focus">
      <div className="sp-head">
        <div className="sp-tabs" role="tablist">
          <button role="tab" aria-selected={view === 'today'} className={view === 'today' ? 'on' : ''} onClick={() => setView('today')}>Today</button>
          <button role="tab" aria-selected={view === 'focus'} className={view === 'focus' ? 'on' : ''} onClick={() => setView('focus')}>Focus</button>
        </div>
        <button className="icon-btn" onClick={onClose} aria-label="Close panel"><LineIcon name="close" size={18} /></button>
      </div>
      <div className="sp-body">{view === 'today' ? <BriefCard /> : <FocusPanel />}</div>
    </aside>
  )
  return body
}

function FocusPanel() {
  const f = useFocus()
  const { state, go } = useApp()
  const len = lengthMs(f.timer.mode, state.settings)
  const pct = Math.max(0, Math.min(1, 1 - f.left / len))
  const task = state.tasks.find((t) => t.id === f.timer.taskId)
  const r = 92, c = 2 * Math.PI * r
  return (
    <div className="fp">
      <div className="fp-ring">
        <svg viewBox="0 0 200 200" aria-hidden><circle cx="100" cy="100" r={r} className="fp-track" /><circle cx="100" cy="100" r={r} className="fp-val" strokeDasharray={c} strokeDashoffset={c * (1 - pct)} /></svg>
        <div className="fp-center"><b>{fmtClock(f.left)}</b><span>{f.timer.mode === 'focus' ? 'Focus' : f.timer.mode === 'short' ? 'Short break' : 'Long break'}</span></div>
      </div>
      <p className="fp-task">{task ? task.title : 'No task picked'}</p>
      <div className="fp-ctrl">
        <button className="icon-btn" onClick={f.reset} aria-label="Reset timer"><LineIcon name="undo" size={20} /></button>
        <button className="play-btn lg" onClick={() => (f.timer.running ? f.pause() : f.start())} aria-label={f.timer.running ? 'Pause' : 'Start focus'}>
          <LineIcon name={f.timer.running ? 'pause' : 'play'} size={24} />
        </button>
        <button className="icon-btn" onClick={f.skip} aria-label="Skip to next"><LineIcon name="skip" size={20} /></button>
      </div>
      <div className="fp-foot">
        {f.active && <button className="btn ghost sm" onClick={f.stop}><LineIcon name="stop" size={16} /> Stop and save</button>}
        <button className="btn ghost sm" onClick={() => go('track', 'timer')}>Pick task and settings</button>
      </div>
    </div>
  )
}
