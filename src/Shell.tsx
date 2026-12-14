// App shell pieces for the minimal layout: left sidebar, right "Today / Focus" panel,
// and the bottom "now and next" bar with the focus timer controls.
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { dailyBrief, type BriefItem } from './lib/brief'
import { today } from './lib/dates'
import { completeTask } from './lib/engine'
import { fmtClock, lengthMs } from './lib/focus'
import { niceTime, toMin } from './lib/schedule'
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

/** Current minute of the day, refreshed every 20 seconds. */
export function useClock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => { const h = setInterval(() => setNow(new Date()), 20_000); return () => clearInterval(h) }, [])
  return now
}

const fmtGap = (min: number) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}`)

/** What is happening now, or what comes next today. */
export function useNowNext() {
  const { state } = useApp()
  const clock = useClock()
  const ref = today(clock)
  const nowMin = clock.getHours() * 60 + clock.getMinutes()
  const b = useMemo(() => dailyBrief(state, ref), [state, ref])
  return useMemo(() => {
    const open = b.timed.filter((t) => !t.done)
    const cur = open.find((t) => toMin(t.time!) <= nowMin && (t.end ?? 0) > nowMin)
    if (cur) return { kind: 'now' as const, item: cur, line: `Now · ends ${niceTime(fmtHM(cur.end!))}`, left: (cur.end ?? 0) - nowMin, span: (cur.end ?? 0) - toMin(cur.time!) }
    const nxt = open.find((t) => toMin(t.time!) > nowMin)
    if (nxt) return { kind: 'next' as const, item: nxt, line: `Next · ${niceTime(nxt.time)}, in ${fmtGap(toMin(nxt.time!) - nowMin)}` }
    const due = b.dueToday.find((t) => !t.done) ?? b.overdue[0]
    if (due) return { kind: 'due' as const, item: due as BriefItem, line: b.overdue[0] === due ? 'Overdue' : 'Due today' }
    return { kind: 'free' as const, item: null, line: 'Nothing else planned today' }
  }, [b, nowMin])
}
const fmtHM = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`

/* ---------- Left sidebar ---------- */

export function SideNav({ tab, unread, onPrefetch }: { tab: Tab; unread: number; onPrefetch: (t: Tab) => void }) {
  const { state, go, open } = useApp()
  const plans = state.plans.filter((p) => !p.paused).slice(0, 6)
  const pct = (id: string) => {
    const mine = state.tasks.filter((t) => t.planId === id && t.status !== 'archived')
    const done = mine.filter((t) => t.status === 'done' || t.history.some((h) => !h.skipped)).length
    return mine.length ? Math.round((done / mine.length) * 100) : 0
  }
  return (
    <nav className="side-nav" aria-label="Main">
      <div className="side-brand"><LineIcon name="logo" size={22} /><span>Remember</span></div>
      <button className="side-item" onClick={() => open?.({ kind: 'search' })}><LineIcon name="search" size={20} /><span>Search</span><kbd>Ctrl K</kbd></button>
      <div className="side-group">
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? 'side-item on' : 'side-item'} aria-current={tab === t.id ? 'page' : undefined}
            onClick={() => go(t.id)} onPointerEnter={() => onPrefetch(t.id)}>
            <LineIcon name={t.icon} size={20} /><span>{t.label}</span>{t.id === 'more' && unread > 0 && <span className="side-count">{unread > 99 ? '99+' : unread}</span>}
          </button>
        ))}
      </div>
      <div className="side-label"><span>Pinned</span></div>
      <div className="side-pins">
        {plans.length === 0 ? (
          <div className="side-empty"><LineIcon name="pin" size={22} /><span>Your plans show up here</span></div>
        ) : plans.map((p) => (
          <button key={p.id} className="side-pin" onClick={() => go('tasks', 'plans')} title={p.name}>
            <span className="pin-art" aria-hidden><LineIcon name="plan" size={16} /></span>
            <span className="pin-text"><b>{p.name}</b><small>Plan · {pct(p.id)}% done</small></span>
          </button>
        ))}
        <button className="side-pin" onClick={() => go('money', 'bills')}>
          <span className="pin-art" aria-hidden><LineIcon name="receipt" size={16} /></span>
          <span className="pin-text"><b>Bills</b><small>Money · autopay and due dates</small></span>
        </button>
        <button className="side-pin" onClick={() => go('track', 'timer')}>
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

export function SidePanel({ view, setView, onClose, sheet }: { view: 'today' | 'focus'; setView: (v: 'today' | 'focus') => void; onClose: () => void; sheet?: boolean }) {
  const body = (
    <aside className={sheet ? 'side-panel as-sheet' : 'side-panel'} aria-label="Today and focus">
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
  if (!sheet) return body
  return <div className="backdrop sp-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>{body}</div>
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

/* ---------- Bottom bar: now / next + focus controls ---------- */

export function NowBar({ panelOpen, onTogglePanel, onOpenSheet, children }: { panelOpen: boolean; onTogglePanel: () => void; onOpenSheet: (v: 'today' | 'focus') => void; children?: ReactNode }) {
  const { update, toast, go } = useApp()
  const f = useFocus()
  const { state } = useApp()
  const nn = useNowNext()
  const len = lengthMs(f.timer.mode, state.settings)
  const pct = Math.max(0, Math.min(1, 1 - f.left / len))
  const ref = today()
  const finish = (id: string) => { update((d) => { const i = d.tasks.findIndex((t) => t.id === id); if (i >= 0) d.tasks[i] = completeTask(d.tasks[i], ref) }); toast('Marked done') }
  const modeLabel = f.timer.mode === 'focus' ? 'Focus' : f.timer.mode === 'short' ? 'Short break' : 'Long break'
  return (
    <footer className="nowbar">
      <div className="nb-left">
        <button className={`nb-art nb-${nn.kind}`} onClick={() => onOpenSheet('today')} aria-label="Open today">
          <LineIcon name={nn.kind === 'free' ? 'check' : nn.kind === 'due' ? 'tasks' : 'clock'} size={20} />
        </button>
        <button className="nb-text linklike" onClick={() => (nn.item ? go('tasks', nn.item.id) : onOpenSheet('today'))}>
          <b>{nn.item ? nn.item.title : 'All clear'}</b>
          <span className={nn.kind === 'due' && nn.line === 'Overdue' ? 'nb-sub bad' : 'nb-sub'}>{nn.line}</span>
        </button>
        {nn.item && <button className="icon-btn nb-done" onClick={() => finish(nn.item!.id)} aria-label={`Mark ${nn.item.title} done`}><LineIcon name="check" size={18} /></button>}
      </div>
      <div className="nb-mid">
        <div className="nb-ctrl">
          <button className="icon-btn nb-hide-sm" onClick={f.reset} aria-label="Reset timer"><LineIcon name="undo" size={18} /></button>
          <button className="icon-btn nb-hide-sm" onClick={f.stop} disabled={!f.active} aria-label="Stop and save"><LineIcon name="stop" size={18} /></button>
          <button className="play-btn" onClick={() => (f.timer.running ? f.pause() : f.start())} aria-label={f.timer.running ? 'Pause focus' : 'Start focus'}>
            <LineIcon name={f.timer.running ? 'pause' : 'play'} size={18} />
          </button>
          <button className="icon-btn nb-hide-sm" onClick={f.skip} aria-label="Skip to next"><LineIcon name="skip" size={18} /></button>
          <button className="icon-btn nb-hide-sm" onClick={() => onOpenSheet('focus')} aria-label="Open focus timer"><LineIcon name="timer" size={18} /></button>
        </div>
        <div className="nb-progress">
          <span className="nb-time">{fmtClock(f.left)}</span>
          <span className="nb-track" aria-hidden><span style={{ transform: `scaleX(${pct})` }} /></span>
          <span className="nb-time">{modeLabel}</span>
        </div>
      </div>
      <div className="nb-right">
        {children}
        <button className={panelOpen ? 'icon-btn on' : 'icon-btn'} onClick={onTogglePanel} aria-pressed={panelOpen} aria-label="Show today panel" title="Today panel"><LineIcon name="sidePanel" size={20} /></button>
      </div>
    </footer>
  )
}
