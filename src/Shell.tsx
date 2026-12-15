// App shell pieces for the minimal layout: left sidebar, right "Today / Focus" panel,
// and the bottom "now and next" bar with the focus timer controls.
import { useState } from 'react'
import { fmtClock, lengthMs } from './lib/focus'
import { useFocus } from './focusTimer'
import BriefCard from './pages/Brief'
import { LineIcon, useApp, type LineName, type Tab } from './ui'

export const TABS: { id: Tab; label: string; icon: LineName }[] = [
  { id: 'home', label: 'Home', icon: 'home' },
  { id: 'calendar', label: 'Calendar', icon: 'calendar' },
  { id: 'tasks', label: 'Tasks', icon: 'tasks' },
  { id: 'track', label: 'Track', icon: 'flame' },
  { id: 'money', label: 'Money', icon: 'money' },
  { id: 'assets', label: 'Assets', icon: 'assets' },
  { id: 'more', label: 'More', icon: 'more' },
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

export function SideNav({ tab, unread, onPrefetch }: { tab: Tab; unread: number; onPrefetch: (t: Tab) => void }) {
  const { state, go, open } = useApp()
  const plans = state.plans.filter((p) => !p.paused).slice(0, 6)
  const pct = (id: string) => {
    const mine = state.tasks.filter((t) => t.planId === id && t.status !== 'archived')
    const done = mine.filter((t) => t.status === 'done' || t.history.some((h) => !h.skipped)).length
    return mine.length ? Math.round((done / mine.length) * 100) : 0
  }
  // collapsed = slim icon rail; the hamburger button toggles it and the choice is remembered
  const [collapsed, setCollapsedRaw] = useState(() => { try { return localStorage.getItem(NAV_KEY) === 'rail' } catch { return false } })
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
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? 'side-item on' : 'side-item'} aria-current={tab === t.id ? 'page' : undefined}
            onClick={() => go(t.id)} onPointerEnter={() => onPrefetch(t.id)} {...tip(t.id === 'more' && unread > 0 ? `${t.label}, ${unread} unread` : t.label)}>
            <LineIcon name={t.icon} size={20} /><span className="side-text">{t.label}</span>{t.id === 'more' && unread > 0 && <span className="side-count">{unread > 99 ? '99+' : unread}</span>}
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

export function TabBar({ tab, unread }: { tab: Tab; unread: number }) {
  const { go } = useApp()
  return (
    <nav className="tabbar" aria-label="Main">
      {TABS.map((t) => (
        <button key={t.id} className={tab === t.id ? 'tb on' : 'tb'} aria-current={tab === t.id ? 'page' : undefined} onClick={() => go(t.id)}>
          <LineIcon name={t.icon} size={22} /><span>{t.label}</span>{t.id === 'more' && unread > 0 && <i className="tb-dot" />}
        </button>
      ))}
    </nav>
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
