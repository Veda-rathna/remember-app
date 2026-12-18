import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ComponentType } from 'react'
import { today } from './lib/dates'
import { generateNotifications, visibleNotifications } from './lib/engine'
import { processAutopay } from './lib/bills'
import { notify, pushState, registerSW } from './lib/device'
import { useCloudStore } from './lib/store'
import { api, type GoogleStatus, type User } from './lib/sync'
import { offlineShort, offlineText } from './lib/offline'
import { applyUploaded, dropAttachment, drain, hasAttachment, listQueued, removeQueued } from './lib/outbox'
import { FocusProvider } from './focusTimer'
import { PENDING_URL_KEY, URL_ACTIONS } from './lib/urlActions'
import { shouldShowGuide } from './lib/guide'
import { AppCtx, Layer, LineIcon, useDialog, useMedia, useExitAnimation, useScrollCue, type PageAdd, type ShellModal, type Tab } from './ui'
import Home from './pages/Home'
import { SideNav, SidePanel, TabBar, TABS } from './Shell'
import { LazyQuickAdd, QuickModal } from './QuickLazy'

// Pages and forms load on demand; Home is in the first download because it opens first.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyComp = ComponentType<any>
const named = <K extends string>(load: () => Promise<Record<K, unknown>>, name: K) =>
  lazy(() => load().then((m) => ({ default: m[name] as AnyComp })))
const loaders = {
  calendar: () => import('./pages/Calendar'),
  tasks: () => import('./pages/Tasks'),
  track: () => import('./pages/Track'),
  assets: () => import('./pages/Assets'),
  money: () => import('./pages/Money'),
  settings: () => import('./pages/More'),
  notifications: () => import('./pages/More'),
}
const PAGES: Record<Tab, ComponentType> = {
  home: Home,
  calendar: lazy(loaders.calendar), tasks: lazy(loaders.tasks), track: lazy(loaders.track),
  assets: lazy(loaders.assets), money: lazy(loaders.money),
  settings: named(loaders.settings, 'Settings'), notifications: named(loaders.notifications, 'NotificationsPage'),
}
const TaskForm = named(loaders.tasks, 'TaskForm') as unknown as ComponentType<{ onClose: () => void }>
const AssetForm = named(loaders.assets, 'AssetForm') as unknown as ComponentType<{ onClose: () => void; onSaved: (id: string) => void }>
const SubscriptionForm = named(loaders.money, 'SubscriptionForm') as unknown as ComponentType<{ onClose: () => void }>
const ExpenseForm = named(loaders.money, 'ExpenseForm') as unknown as ComponentType<{ onClose: () => void }>
const IncomeForm = named(loaders.money, 'IncomeForm') as unknown as ComponentType<{ onClose: () => void }>
const ReceivedForm = named(loaders.money, 'ReceivedForm') as unknown as ComponentType<{ onClose: () => void }>
const ImportPlan = named(() => import('./pages/Plans'), 'ImportPlan') as unknown as ComponentType<{ onClose: () => void }>
const TemplatePicker = named(() => import('./pages/Templates'), 'TemplatePicker') as unknown as ComponentType<{ onClose: () => void }>
const Search = lazy(() => import('./Search'))
const AutoPlan = lazy(() => import('./pages/AutoPlan'))
const Today = lazy(() => import('./pages/Today'))
const Guide = lazy(() => import('./Guide'))

const isTab = (t: string | null): t is Tab => !!t && TABS.some((x) => x.id === t)
/** Old links (notifications, Google sign-in, saved shortcuts) still say ?tab=more. */
const fromUrl = (t: string | null, focus?: string): Tab | null => (t === 'more' ? (focus === 'settings' ? 'settings' : 'notifications') : isTab(t) ? t : null)
type AddKind = null | 'menu' | 'task' | 'asset' | 'sub' | 'expense' | 'income' | 'received' | 'import' | 'template'
/** The add button each page starts with, before the page itself loads and sets its own. */
const DEFAULT_ADD: Partial<Record<Tab, { label: string; kind: Exclude<AddKind, null> }>> = {
  home: { label: 'Add', kind: 'menu' },
  tasks: { label: 'New task', kind: 'task' },
  assets: { label: 'New asset', kind: 'asset' },
  money: { label: 'Add expense', kind: 'expense' },
}

const SYNC_LABEL = { loading: 'Loading', saving: 'Saving', offline: 'Offline', error: 'Not saved', saved: '' } as const
const GOOGLE_MSG: Record<string, string> = {
  connected: 'Google Calendar connected. Check what will sync, then start it.', cancelled: 'Google Calendar was not connected.',
  failed: 'Could not connect Google Calendar. Please try again.', 'not-configured': 'Google sync is not set up on the server yet.',
}

/** Reads ?tab=, ?focus=, ?action= and ?google= (from notifications, home-screen shortcuts and the Google sign-in), then clears them. */
function takeUrl() {
  // a link opened while signed out was parked by the sign-in screen
  let pending = ''
  try { pending = sessionStorage.getItem(PENDING_URL_KEY) ?? ''; sessionStorage.removeItem(PENDING_URL_KEY) } catch { /* ignore */ }
  const p = new URLSearchParams(location.search || pending)
  const out = { tab: p.get('tab'), focus: p.get('focus') ?? undefined, action: p.get('action'), voice: p.get('voice'), google: p.get('google'), view: p.get('view') }
  if (location.search) history.replaceState(null, '', '/')
  return out
}

export default function App({ user, onSignedOut, signOut }: { user: User; onSignedOut: () => void; signOut: (flush: () => Promise<boolean>, pending?: number) => void }) {
  const toastRef = useRef<(msg: string) => void>(() => {})
  const { state, update, replace, status, ready, loadError, flush, retry, refresh, pending, lastSynced } = useCloudStore(user, { onSignedOut, onNotice: (m) => toastRef.current(m) })
  const [start] = useState(takeUrl)
  const [tab, setTab] = useState<Tab>(fromUrl(start.tab, start.focus) ?? 'home')
  const [focus, setFocus] = useState<string | undefined>(start.focus)
  const [toastMsg, setToast] = useState<{ msg: string; undo?: () => void; id: number } | null>(null)
  const [add, setAdd] = useState<AddKind>(start.action === 'quick' ? 'menu' : (URL_ACTIONS.filter((a) => a !== 'quick')).find((a) => a === start.action) ?? null)
  // ?action=quick opens the Add menu with the box focused (and ?voice=1 starts the mic)
  const [quickStart, setQuickStart] = useState(start.action === 'quick' ? { voice: start.voice === '1' } : null)
  useEffect(() => { if (add !== 'menu') setQuickStart(null) }, [add])
  const [modal, setModal] = useState<ShellModal | null>(start.view === 'today' ? { kind: 'today' } : null)
  const [google, setGoogle] = useState<GoogleStatus | null>(null)
  const wide = useWide()
  // the first-run guide: shown by itself after sign-up, or on request from Settings
  const [guideAsked, setGuideAsked] = useState(false)
  const [guideHidden, setGuideHidden] = useState(false)
  useEffect(() => {
    const h = () => { setGuideHidden(false); setGuideAsked(true) }
    window.addEventListener('remember:guide', h)
    return () => window.removeEventListener('remember:guide', h)
  }, [])
  // the right panel stays closed until asked for (the toggle and the saved choice stay)
  const [panel, setPanelRaw] = useState(() => {
    let s: string | null = null
    try { s = localStorage.getItem('remember.panel') } catch { /* ignore */ }
    return s ? s === '1' : false
  })
  const setPanel = (v: boolean) => { setPanelRaw(v); try { localStorage.setItem('remember.panel', v ? '1' : '0') } catch { /* ignore */ } }
  const [calPanel, setCalPanel] = useState(false)
  const [panelView, setPanelView] = useState<'today' | 'focus'>('today')
  const [pageAdd, setPageAdd] = useState<PageAdd | null>(null)
  const stateRef = useRef(state)
  stateRef.current = state
  // the header sits above the scroller; it gets a hairline only once the page has scrolled under it
  const colRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const col = colRef.current
    const main = col?.querySelector<HTMLElement>('.app-main')
    if (!col || !main) return
    const on = () => { const v = main.scrollTop > 0; if ((col.dataset.scrolled === '1') !== v) { if (v) col.dataset.scrolled = '1'; else delete col.dataset.scrolled } }
    on()
    main.addEventListener('scroll', on, { passive: true })
    return () => main.removeEventListener('scroll', on)
  }, [ready, tab, focus])

  const toast = useCallback((msg: string, undo?: () => void) => {
    const id = Date.now()
    setToast({ msg, undo, id })
    setTimeout(() => setToast((t) => (t?.id === id ? null : t)), undo ? 6000 : 3000)
  }, [])
  toastRef.current = toast
  const go = useCallback((t: Tab, f?: string) => { setTab(t); setFocus(f ? `${f}` : undefined); document.querySelector('.app-main')?.scrollTo(0, 0) }, [])

  useEffect(() => {
    const h = (e: Event) => setAdd((e as CustomEvent).detail)
    window.addEventListener('remember:add', h)
    return () => window.removeEventListener('remember:add', h)
  }, [])

  // Service worker: offline cache and push. Registered after the first paint so it never slows the start.
  useEffect(() => {
    const t = setTimeout(() => void registerSW(), 1500)
    const onMsg = (e: MessageEvent) => {
      if (e.data?.type !== 'open') return
      const p = new URL(e.data.url).searchParams
      if (p.get('view') === 'today') setModal({ kind: 'today' })
      const t = fromUrl(p.get('tab'), p.get('focus') ?? undefined)
      if (t) go(t, p.get('focus') ?? undefined)
    }
    navigator.serviceWorker?.addEventListener('message', onMsg)
    return () => { clearTimeout(t); navigator.serviceWorker?.removeEventListener('message', onMsg) }
  }, [go])

  // Keyboard: Ctrl/Cmd+K or "/" opens search.
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement)?.tagName)
      if ((e.key === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !typing)) { e.preventDefault(); setModal({ kind: 'search' }) }
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [])

  // Google Calendar: status once, then a sync shortly after each save and every few minutes.
  useEffect(() => {
    if (!ready) return
    if (start.google) toast(GOOGLE_MSG[start.google] ?? 'Google Calendar updated')
    api.googleStatus().then(setGoogle).catch(() => setGoogle(null))
  }, [ready, start.google, toast])
  const syncing = useRef(false)
  // only sync automatically once the person has checked and started it
  const googleOn = !!google?.connected && (google.mode ?? 'on') === 'on'
  const googleSync = useCallback(async () => {
    if (syncing.current || !navigator.onLine) return
    syncing.current = true
    try {
      const r = await api.googleSync() as Awaited<ReturnType<typeof api.googleSync>> & { paused?: string }
      if (r.changed) refresh()
      if (r.paused) setGoogle(await api.googleStatus().catch(() => null))
      else setGoogle((g) => (g ? { ...g, lastSync: new Date().toISOString(), lastError: null } : g))
    } catch (e) {
      // offline failures are not shown; the sync runs again when the connection returns
      if ((e as { status?: number }).status === 0) return
      // paused or waiting for review on the server: pick up the real state
      if ((e as { status?: number }).status === 423) setGoogle(await api.googleStatus().catch(() => null))
      else setGoogle((g) => (g ? { ...g, lastError: (e as Error).message } : g))
    } finally { syncing.current = false }
  }, [refresh])
  useEffect(() => {
    if (!googleOn || status !== 'saved') return
    const t = setTimeout(googleSync, 6000)
    return () => clearTimeout(t)
  }, [googleOn, status, state.tasks, googleSync])
  useEffect(() => {
    if (!googleOn) return
    void googleSync()
    const t = setInterval(() => document.visibilityState === 'visible' && googleSync(), 5 * 60_000)
    return () => clearInterval(t)
  }, [googleOn, googleSync])

  useEffect(() => {
    if (!googleOn) return
    const on = () => void googleSync()
    window.addEventListener('online', on)
    return () => window.removeEventListener('online', on)
  }, [googleOn, googleSync])

  // Offline bar: shown while offline; after reconnecting it says "All changes saved" for 3 seconds.
  const [online, setOnline] = useState(() => navigator.onLine)
  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off) }
  }, [])
  const offline = status === 'offline' || !online
  const [bar, setBar] = useState<'' | 'offline' | 'saved'>('')
  useEffect(() => {
    if (offline) { setBar('offline'); return }
    if (bar !== 'offline') return
    if (status === 'saved') setBar('saved')
  }, [offline, status, bar])
  useEffect(() => {
    if (bar !== 'saved') return
    const t = setTimeout(() => setBar(''), 3000)
    return () => clearTimeout(t)
  }, [bar])

  // Files attached while offline upload once the connection is back.
  const draining = useRef(false)
  const drainFiles = useCallback(async () => {
    if (draining.current || !navigator.onLine) return
    draining.current = true
    try {
      const entries = await listQueued(user.id)
      if (!entries.length) return
      await drain(entries, {
        wanted: (id) => hasAttachment(stateRef.current, id),
        upload: (e) => api.uploadFile(e.name, e.type, e.data),
        uploaded: (id, a) => update((d) => { Object.assign(d, applyUploaded(d, id, a)) }),
        dropped: (e, why) => { update((d) => { Object.assign(d, dropAttachment(d, e.id)) }); toastRef.current(`${e.name} could not be uploaded: ${why}`) },
        remove: removeQueued,
      })
    } catch { /* try again on the next reconnect */ } finally { draining.current = false }
  }, [user.id, update])
  useEffect(() => {
    if (!ready) return
    void drainFiles()
    window.addEventListener('online', drainFiles)
    return () => window.removeEventListener('online', drainFiles)
  }, [ready, drainFiles])

  // Reminder engine while the app is open, autopay, and the device time zone for server reminders.
  useEffect(() => {
    if (!ready) return
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone
    if (tz && stateRef.current.settings.timezone !== tz) update((d) => { d.settings.timezone = tz })
    let pushOn = false
    void pushState().then((p) => { pushOn = p === 'on' })
    const tick = () => {
      const ref = today()
      const draft = structuredClone(stateRef.current)
      const paid = processAutopay(draft, ref)
      if (paid.length) {
        update((d) => { d.subscriptions = draft.subscriptions; d.tasks = draft.tasks })
        toast(paid.length === 1 ? `Autopay recorded: ${paid[0].name}` : `Autopay recorded for ${paid.length} bills`)
      }
      const fresh = generateNotifications(stateRef.current, ref)
      if (!fresh.length) return
      update((d) => { d.notifications = [...fresh, ...d.notifications].slice(0, 300) })
      // with push on, the server sends these; avoid showing them twice
      if (!pushOn) for (const n of fresh.slice(0, 3)) void notify(n.title, n.body, n.key)
    }
    // first run just after the first paint, so it never delays opening the app
    const first = setTimeout(tick, 400)
    const h = setInterval(tick, 60_000)
    const vis = () => document.visibilityState === 'visible' && tick()
    document.addEventListener('visibilitychange', vis)
    return () => { clearTimeout(first); clearInterval(h); document.removeEventListener('visibilitychange', vis) }
  }, [ready, update, toast, state.tasks, state.schedules, state.subscriptions, state.assets, state.budgets, state.manualExpenses, state.incomes])

  // Save last month's net worth the first time the app opens in a new month (the id is the month, so devices merge to one).
  const snapDone = useRef(false)
  useEffect(() => {
    if (!ready || snapDone.current) return
    snapDone.current = true
    // loaded on its own so the net worth maths stays out of the first download
    void import('./lib/networth').then(({ snapshotIfDue }) => {
      const snap = snapshotIfDue(stateRef.current, today())
      if (snap) update((d) => { if (!d.netWorthSnaps.some((x) => x.id === snap.id)) d.netWorthSnaps.push(snap) })
    })
  }, [ready, update])

  // Warm the other pages once the first one is on screen, so switching tabs is instant.
  useEffect(() => {
    if (!ready) return
    const slow = (navigator as { connection?: { saveData?: boolean; effectiveType?: string } }).connection
    if (slow?.saveData || /2g/.test(slow?.effectiveType ?? '')) return
    const t = setTimeout(() => {
      const idle = (window as { requestIdleCallback?: (f: () => void) => number }).requestIdleCallback ?? ((f: () => void) => setTimeout(f, 300))
      idle(() => { for (const l of Object.values(loaders)) void l() })
    }, 2500)
    return () => clearTimeout(t)
  }, [ready])

  if (!ready) return <Splash error={loadError} onRetry={retry} onSignOut={() => signOut(flush, pending)} />

  const unread = visibleNotifications(state.notifications).filter((n) => !n.read).length
  const Page = PAGES[tab]
  // each page has its own add button; a page can change it (or hide it) with usePageAdd
  const ownAdd = pageAdd ? (pageAdd.label ? pageAdd : null) : DEFAULT_ADD[tab]
  const addLabel = ownAdd?.label
  const runAdd = () => {
    if (!ownAdd) return
    if ('kind' in ownAdd) setAdd(add === ownAdd.kind ? null : ownAdd.kind)
    else ownAdd.run()
  }
  // the calendar needs the width, so there the panel opens only on request
  const showPanel = wide && (tab === 'calendar' ? calPanel : panel)

  return (
    <AppCtx.Provider value={{ state, update, replace, toast, go, focus, user, sync: status, signOut: () => signOut(flush, pending), pending, lastSynced, refresh, google, setGoogle, open: setModal, setPageAdd }}>
      <FocusProvider>
        <div className={`app ${showPanel ? 'with-panel' : ''} tab-${tab}`}>
          <SideNav tab={tab} onPrefetch={(t) => { if (t !== 'home') void loaders[t]() }} />
          <div className="app-col" ref={colRef}>
            <header className="app-head">
              <h1 key={tab} className="title-anim">{TABS.find((t) => t.id === tab)!.label}</h1>
              <span className="top-tools">
                {!bar && SYNC_LABEL[status] && <span className={`sync-chip sync-${status}`} role="status" title={status === 'offline' ? 'Changes are kept on this device and saved when you are back online' : undefined}>{SYNC_LABEL[status]}</span>}
                <button className="bell top-search" aria-label="Search everything" title="Search (Ctrl+K)" onClick={() => setModal({ kind: 'search' })}><LineIcon name="search" /></button>
                {tab !== 'notifications' && <button className="bell" aria-label={`Notifications, ${unread} unread`} onClick={() => go('notifications')}>
                  <LineIcon name="bell" />{unread > 0 && <span className="badge">{unread > 99 ? '99+' : unread}</span>}
                </button>}
                {wide && <button className={showPanel ? 'bell on' : 'bell'} aria-pressed={showPanel} aria-label="Today and focus panel" title="Today and focus panel"
                  onClick={() => (tab === 'calendar' ? setCalPanel(!calPanel) : setPanel(!panel))}><LineIcon name="sidePanel" /></button>}
                {addLabel && <button className="btn primary sm add-btn" aria-label={addLabel} aria-haspopup={ownAdd && 'kind' in ownAdd && ownAdd.kind === 'menu' ? 'dialog' : undefined} onClick={runAdd}><LineIcon name="plus" size={18} /> <span className="add-text">{addLabel}</span></button>}
              </span>
            </header>
            {bar && (
              <div className={`off-bar off-${bar}`} role="status">
                {bar === 'offline'
                  ? <><span className="off-long">{offlineText(pending)}</span><span className="off-short">{offlineShort(pending)}</span></>
                  : 'All changes saved'}
              </div>
            )}
            <main className={tab === 'calendar' ? 'app-main main-cal' : 'app-main'}>
              <div className="page-wrap" key={tab + (focus ?? '')}>
                <Suspense fallback={<PageLoading />}><Page /></Suspense>
              </div>
            </main>
          </div>
          {showPanel && <SidePanel view={panelView} setView={setPanelView} onClose={() => (tab === 'calendar' ? setCalPanel(false) : setPanel(false))} />}
          <TabBar tab={tab} />
          {add === 'menu' && <AddMenu setAdd={setAdd} focusBox={!!quickStart} voice={quickStart?.voice} />}
          <Suspense fallback={null}>
            {add === 'task' && <TaskForm onClose={() => setAdd(null)} />}
            {add === 'asset' && <AssetForm onClose={() => setAdd(null)} onSaved={(id) => go('assets', id)} />}
            {add === 'sub' && <SubscriptionForm onClose={() => setAdd(null)} />}
            {add === 'expense' && <ExpenseForm onClose={() => setAdd(null)} />}
            {add === 'income' && <IncomeForm onClose={() => setAdd(null)} />}
            {add === 'received' && <ReceivedForm onClose={() => setAdd(null)} />}
            {add === 'template' && <TemplatePicker onClose={() => setAdd(null)} />}
            {add === 'import' && <ImportPlan onClose={() => setAdd(null)} />}
            {modal?.kind === 'search' && <Search onClose={() => setModal(null)} />}
            {modal?.kind === 'quick' && <QuickModal text={modal.text} onClose={() => setModal(null)} />}
            {modal?.kind === 'today' && <Today onClose={() => setModal(null)} />}
            {modal?.kind === 'autoplan' && <AutoPlan taskIds={modal.taskIds} days={modal.days} onClose={() => setModal(null)} />}
          </Suspense>
          {ready && !guideHidden && (guideAsked || shouldShowGuide(state)) && state.settings.guideDone !== true && <Suspense fallback={null}><Guide onClose={() => { setGuideHidden(true); setGuideAsked(false) }} /></Suspense>}
          {toastMsg && <Toast key={toastMsg.id} msg={toastMsg.msg} undo={toastMsg.undo && (() => { toastMsg.undo!(); setToast(null) })} />}
        </div>
      </FocusProvider>
    </AppCtx.Provider>
  )
}

function Toast({ msg, undo }: { msg: string; undo?: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useExitAnimation(ref)
  return (
    <div className="toast" role="status" ref={ref}>
      {msg}
      {undo && <button className="linklike undo" onClick={undo}>Undo</button>}
    </div>
  )
}

function AddMenu({ setAdd, focusBox, voice }: { setAdd: (a: AddKind) => void; focusBox?: boolean; voice?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const back = useRef<HTMLDivElement>(null)
  useDialog(ref, () => setAdd(null))
  useExitAnimation(back)
  const scroll = useRef<HTMLDivElement>(null)
  useScrollCue(scroll)
  return (
    <Layer>
      <div className="backdrop" ref={back} onMouseDown={(e) => e.target === e.currentTarget && setAdd(null)}>
        <div className="sheet add-sheet" role="dialog" aria-modal="true" aria-label="Add new" ref={ref} tabIndex={-1}>
          <div className="sheet-head"><h2>Add new</h2><button className="icon-btn" onClick={() => setAdd(null)} aria-label="Close"><LineIcon name="close" size={20} /></button></div>
          <div className="sheet-scroll" ref={scroll}>
            <LazyQuickAdd autoFocus={focusBox} voice={voice} onDone={() => setAdd(null)} />
            <div className="sheet-list">
              <button className="sheet-btn enter" style={{ ['--i' as string]: 0 }} onClick={() => setAdd('expense')}><LineIcon name="receipt" size={20} /><span className="sb-t"><b>Expense</b><span>Groceries, fuel, shopping</span></span></button>
              <button className="sheet-btn enter" style={{ ['--i' as string]: 1 }} onClick={() => setAdd('income')}><LineIcon name="income" size={20} /><span className="sb-t"><b>Income</b><span>Salary, rent, business</span></span></button>
              <button className="sheet-btn enter" style={{ ['--i' as string]: 2 }} onClick={() => setAdd('received')}><LineIcon name="gift" size={20} /><span className="sb-t"><b>Received money</b><span>Dad sent money, gift, refund. Not income</span></span></button>
              <button className="sheet-btn enter" style={{ ['--i' as string]: 2 }} onClick={() => setAdd('task')}><LineIcon name="tasks" size={20} /><span className="sb-t"><b>Task or bill</b><span>Rent, bills, chores</span></span></button>
              <button className="sheet-btn enter" style={{ ['--i' as string]: 3 }} onClick={() => setAdd('asset')}><LineIcon name="assets" size={20} /><span className="sb-t"><b>Asset and maintenance</b><span>Service by km or date</span></span></button>
              <button className="sheet-btn enter" style={{ ['--i' as string]: 4 }} onClick={() => setAdd('sub')}><LineIcon name="money" size={20} /><span className="sb-t"><b>Subscription</b><span>Streaming, mobile, gym</span></span></button>
              <button className="sheet-btn enter" style={{ ['--i' as string]: 5 }} onClick={() => setAdd('import')}><LineIcon name="scroll" size={20} /><span className="sb-t"><b>Import schedule (CSV / Excel)</b><span>CSV or Excel study plan</span></span></button>
              <button className="sheet-btn enter" style={{ ['--i' as string]: 6 }} onClick={() => setAdd('template')}><LineIcon name="copy" size={20} /><span className="sb-t"><b>Task from template</b><span>Month-end bills, packing</span></span></button>
            </div>
          </div>
          <div className="modal-foot"><button className="btn ghost" onClick={() => setAdd(null)}>Cancel</button></div>
        </div>
      </div>
    </Layer>
  )
}

function PageLoading() {
  return <div className="page page-loading" aria-busy="true"><span className="skel" /><span className="skel" /><span className="skel short" /></div>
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

/** True on screens wide enough to keep the right panel open beside the page. */
const useWide = () => useMedia('(min-width: 1200px)')
