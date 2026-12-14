import { useCallback, useEffect, useRef, useState } from 'react'
import { today } from './lib/dates'
import { generateNotifications, visibleNotifications } from './lib/engine'
import { useCloudStore } from './lib/store'
import type { User } from './lib/sync'
import { AppCtx, LineIcon, type LineName, type Tab } from './ui'
import Home from './pages/Home'
import Tasks, { TaskForm } from './pages/Tasks'
import Assets, { AssetForm } from './pages/Assets'
import Money, { ExpenseForm, IncomeForm, SubscriptionForm } from './pages/Money'
import More from './pages/More'
import CalendarPage from './pages/Calendar'
import { ImportPlan } from './pages/Plans'

const TABS: { id: Tab; label: string; icon: LineName }[] = [
  { id: 'home', label: 'Home', icon: 'home' },
  { id: 'calendar', label: 'Calendar', icon: 'calendar' },
  { id: 'tasks', label: 'Tasks', icon: 'tasks' },
  { id: 'assets', label: 'Assets', icon: 'assets' },
  { id: 'money', label: 'Money', icon: 'money' },
  { id: 'more', label: 'More', icon: 'more' },
]

const SYNC_LABEL = { loading: 'Loading', saving: 'Saving', offline: 'Offline', error: 'Not saved', saved: '' } as const

export default function App({ user, onSignedOut, signOut }: { user: User; onSignedOut: () => void; signOut: (flush: () => Promise<boolean>) => void }) {
  const toastRef = useRef<(msg: string) => void>(() => {})
  const { state, update, replace, status, ready, loadError, flush, retry } = useCloudStore(user, { onSignedOut, onNotice: (m) => toastRef.current(m) })
  const [tab, setTab] = useState<Tab>('home')
  const [focus, setFocus] = useState<string | undefined>()
  const [toastMsg, setToast] = useState<{ msg: string; undo?: () => void; id: number } | null>(null)
  const [add, setAdd] = useState<null | 'menu' | 'task' | 'asset' | 'sub' | 'expense' | 'income' | 'import'>(null)
  const stateRef = useRef(state)
  stateRef.current = state

  const toast = useCallback((msg: string, undo?: () => void) => {
    const id = Date.now()
    setToast({ msg, undo, id })
    setTimeout(() => setToast((t) => (t?.id === id ? null : t)), undo ? 6000 : 3000)
  }, [])
  toastRef.current = toast
  const go = useCallback((t: Tab, f?: string) => { setTab(t); setFocus(f ? `${f}` : undefined); window.scrollTo(0, 0) }, [])

  useEffect(() => {
    const h = (e: Event) => setAdd((e as CustomEvent).detail)
    window.addEventListener('remember:add', h)
    return () => window.removeEventListener('remember:add', h)
  }, [])

  // Reminder engine: check now and every minute while the app is open.
  useEffect(() => {
    if (!ready) return
    const tick = () => {
      const fresh = generateNotifications(stateRef.current, today())
      if (!fresh.length) return
      update((d) => { d.notifications = [...fresh, ...d.notifications].slice(0, 300) })
      if ('Notification' in window && Notification.permission === 'granted') {
        for (const n of fresh.slice(0, 3)) try { new Notification(n.title, { body: n.body, icon: '/icon.svg', tag: n.key }) } catch { /* ignore */ }
      }
    }
    tick()
    const h = setInterval(tick, 60_000)
    const vis = () => document.visibilityState === 'visible' && tick()
    document.addEventListener('visibilitychange', vis)
    return () => { clearInterval(h); document.removeEventListener('visibilitychange', vis) }
  }, [ready, update, state.tasks, state.schedules, state.subscriptions, state.assets, state.budgets, state.manualExpenses, state.incomes])

  if (!ready) return <Splash error={loadError} onRetry={retry} onSignOut={() => signOut(flush)} />

  const unread = visibleNotifications(state.notifications).filter((n) => !n.read).length
  const Page = { home: Home, calendar: CalendarPage, tasks: Tasks, assets: Assets, money: Money, more: More }[tab]

  return (
    <AppCtx.Provider value={{ state, update, replace, toast, go, focus, user, sync: status, signOut: () => signOut(flush) }}>
      <div className="shell">
        <nav className="nav" aria-label="Main">
          <div className="brand"><LineIcon name="logo" size={26} /> Remember</div>
          {TABS.map((t) => (
            <button key={t.id} className={tab === t.id ? 'nav-btn on' : 'nav-btn'} aria-current={tab === t.id ? 'page' : undefined} onClick={() => go(t.id)}>
              <span className="nav-icon" aria-hidden><LineIcon name={t.icon} /></span><span>{t.label}</span>{t.id === 'more' && unread > 0 && <span className="nav-dot" />}
            </button>
          ))}
        </nav>
        <main className={tab === 'calendar' ? 'main main-cal' : 'main'}>
          <header className="top">
            <h1 key={tab} className="title-anim">{tab === 'home' ? 'Remember' : TABS.find((t) => t.id === tab)!.label}</h1>
            {SYNC_LABEL[status] && <span className={`sync-chip sync-${status}`} role="status" title={status === 'offline' ? 'Changes are kept on this device and saved when you are back online' : undefined}>{SYNC_LABEL[status]}</span>}
            <button className="bell" aria-label={`Notifications, ${unread} unread`} onClick={() => go('more')}>
              <LineIcon name="bell" />{unread > 0 && <span className="badge">{unread > 99 ? '99+' : unread}</span>}
            </button>
          </header>
          <div className="page-wrap" key={tab + (focus ?? '')}><Page /></div>
        </main>
        {tab !== 'calendar' && <button className={`fab ${add === 'menu' ? 'open' : ''}`} onClick={() => setAdd(add === 'menu' ? null : 'menu')} aria-label="Add"><span className="fab-plus">+</span><span className="fab-text">Add</span></button>}
        {add === 'menu' && (
          <div className="backdrop" onMouseDown={(e) => e.target === e.currentTarget && setAdd(null)}>
            <div className="sheet" role="dialog" aria-label="Add new">
              <h2>Add new</h2>
              <div className="sheet-grid">
                <button className="sheet-btn enter" style={{ ['--i' as string]: 0 }} onClick={() => setAdd('expense')}><b><LineIcon name="receipt" size={18} /> Expense</b><span>Groceries, fuel, shopping</span></button>
                <button className="sheet-btn enter" style={{ ['--i' as string]: 1 }} onClick={() => setAdd('income')}><b><LineIcon name="income" size={18} /> Income</b><span>Salary, rent, business</span></button>
              </div>
              <button className="sheet-btn enter" style={{ ['--i' as string]: 2 }} onClick={() => setAdd('task')}><b><LineIcon name="tasks" size={18} /> Task or bill</b><span>One-time or repeating: rent, bills, chores, renewals</span></button>
              <button className="sheet-btn enter" style={{ ['--i' as string]: 3 }} onClick={() => setAdd('asset')}><b><LineIcon name="assets" size={18} /> Asset and maintenance</b><span>Bike, car, AC, RO purifier, generator, with service by km or date</span></button>
              <button className="sheet-btn enter" style={{ ['--i' as string]: 4 }} onClick={() => setAdd('sub')}><b><LineIcon name="money" size={18} /> Subscription</b><span>Streaming, mobile, broadband, gym, free trials</span></button>
              <button className="sheet-btn enter" style={{ ['--i' as string]: 5 }} onClick={() => setAdd('import')}><b><LineIcon name="scroll" size={18} /> Import schedule (CSV / Excel)</b><span>A study or work plan from ChatGPT or Claude, e.g. DSA prep</span></button>
              <button className="btn ghost" onClick={() => setAdd(null)}>Cancel</button>
            </div>
          </div>
        )}
        {add === 'task' && <TaskForm onClose={() => setAdd(null)} />}
        {add === 'asset' && <AssetForm onClose={() => setAdd(null)} onSaved={(id) => go('assets', id)} />}
        {add === 'sub' && <SubscriptionForm onClose={() => setAdd(null)} />}
        {add === 'expense' && <ExpenseForm onClose={() => setAdd(null)} />}
        {add === 'income' && <IncomeForm onClose={() => setAdd(null)} />}
        {add === 'import' && <ImportPlan onClose={() => setAdd(null)} />}
        {toastMsg && (
          <div className="toast" role="status" key={toastMsg.id}>
            {toastMsg.msg}
            {toastMsg.undo && <button className="linklike undo" onClick={() => { toastMsg.undo!(); setToast(null) }}>Undo</button>}
          </div>
        )}
      </div>
    </AppCtx.Provider>
  )
}

export function Splash({ error, onRetry, onSignOut }: { error?: string; onRetry?: () => void; onSignOut?: () => void }) {
  return (
    <div className="auth-wrap">
      <div className="auth-card splash">
        <div className="auth-brand"><LineIcon name="logo" size={34} /> Remember</div>
        {error ? (
          <>
            <p className="auth-error" role="alert">{error}</p>
            <div className="toolbar">
              {onRetry && <button className="btn primary" onClick={onRetry}>Try again</button>}
              {onSignOut && <button className="btn ghost" onClick={onSignOut}>Sign out</button>}
            </div>
          </>
        ) : <p className="hint">Loading your data…</p>}
      </div>
    </div>
  )
}
