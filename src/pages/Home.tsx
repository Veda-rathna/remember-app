import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { notifyDone } from '../lib/blocking'
import type React from 'react'
import { addDays, nice, relative, today } from '../lib/dates'
import { allItems, completeTask, monthlyEquivalent, needsAttention, renewSub, undoComplete, upcomingObligations, type Item } from '../lib/engine'
import { AnimatedNumber, Empty, LineIcon, type LineName, Pill, Progress, Ring, money, stagger, useApp } from '../ui'
import { budgetInfo, incomeIn, paceOver, periodRange, receiveIncome, spentIn } from '../lib/finance'
import { scheduleHealth, type Health } from '../lib/schedule'
import { Modal } from '../ui'
import { snoozeTask } from '../lib/taskflow'
import { offerAfterPush } from '../PushOffer'
import { LazyQuickAdd } from '../QuickLazy'
const WorkloadMeter = lazy(() => import('../WorkloadMeter').then((m) => ({ default: m.WorkloadMeter })))
import { goalProgress } from '../lib/goals'
import { inboxCount } from '../lib/inbox'
import '../inbox.css'
const WaitingAction = lazy(() => import('./TaskWaiting').then((m) => ({ default: m.WaitingAction })))
import { bufferState } from '../lib/buffer'
import { criticalTasks } from '../lib/critical'
import { CritMark } from '../CritMark'
import { nudgeArea } from '../lib/balance'
import { nudgeText } from '../lib/brief'
import '../pages/balance.css'

const TaskFormLazy = lazy(() => import('./Tasks').then((m) => ({ default: m.TaskForm })))
const RecordServiceModal = lazy(() => import('./Assets').then((m) => ({ default: m.RecordServiceModal })))

function Meter({ label, h, onOpen }: { label: string; h: Health; onOpen: () => void }) {
  return (
    <button className={`meter meter-${h.level} linklike`} onClick={onOpen} aria-label={`${label}: ${h.label}, score ${h.score} of 100. Show causes`}>
      <span className="meter-top"><b>{label}</b><span>{h.label}</span></span>
      <span className="meter-bar"><span className="meter-fill" style={{ clipPath: `inset(0 ${100 - Math.max(4, h.score)}% 0 0 round 999px)` }} /><span className="meter-pin" style={{ left: `${Math.max(2, Math.min(98, h.score))}%` }} /></span>
      <span className="meter-sub">{h.overlaps ? `${h.overlaps} overlap${h.overlaps > 1 ? 's' : ''}` : h.causes.length ? `${h.causes.length} issue${h.causes.length > 1 ? 's' : ''}` : 'No clashes'}</span>
    </button>
  )
}

export function HealthCard() {
  const { state } = useApp()
  const ref = today()
  const day = useMemo(() => scheduleHealth(state, ref, ref, ref), [state, ref])
  const week = useMemo(() => scheduleHealth(state, ref, addDays(ref, 6), ref), [state, ref])
  const [open, setOpen] = useState<null | 'day' | 'week'>(null)
  const h = open === 'day' ? day : week
  return (
    <section className="card health enter" style={stagger(5)}>
      <div className="health-head"><h2 className="section-title">Schedule health</h2><span className="muted small">Green is calm. It turns red as things overlap or pile up.</span></div>
      <div className="meters">
        <Meter label="Today" h={day} onOpen={() => setOpen('day')} />
        <Meter label="This week" h={week} onOpen={() => setOpen('week')} />
      </div>
      {open && (
        <Modal title={`${open === 'day' ? 'Today' : 'This week'}: ${h.label}`} onClose={() => setOpen(null)}>
          <span className={`meter meter-${h.level}`}><span className="meter-bar"><span className="meter-fill" style={{ clipPath: `inset(0 ${100 - Math.max(4, h.score)}% 0 0 round 999px)` }} /></span></span>
          <p className="muted">Score {h.score} of 100. Lower is better.</p>
          {h.causes.length === 0 ? <p>Nothing overlaps and no day is overloaded.</p> : (
            <ul className="history">{h.causes.map((c, i) => <li key={i} className="cause"><LineIcon name={c.kind === 'overlap' ? 'warn' : c.kind === 'overdue' ? 'clock' : 'dot'} size={16} /><span>{c.text}</span></li>)}</ul>
          )}
          <p className="hint">Counts: overlapping items, more than 8 hours planned, 3+ hours with no break, 3+ deadlines on one day, and overdue tasks. Items without a time are not checked for overlaps.</p>
        </Modal>
      )}
    </section>
  )
}

const KIND_ICON: Record<Item['kind'], LineName> = { task: 'check', maintenance: 'wrench', subscription: 'repeat', warranty: 'shield', income: 'income', budget: 'chart', renewal: 'repeat', goal: 'target', account: 'bank', backup: 'download' }

export function SnoozeButtons({ onSnooze }: { onSnooze: (until: string) => void }) {
  const [open, setOpen] = useState(false)
  if (!open) return <button className="btn ghost" onClick={() => setOpen(true)}>Snooze</button>
  const t = today()
  return (
    <span className="snooze">
      <button className="btn ghost sm" onClick={() => onSnooze(addDays(t, 1))}>Tomorrow</button>
      <button className="btn ghost sm" onClick={() => onSnooze(addDays(t, 3))}>3 days</button>
      <button className="btn ghost sm" onClick={() => onSnooze(addDays(t, 7))}>1 week</button>
    </span>
  )
}

function PickSnooze({ onSnooze }: { onSnooze: (until: string) => void }) {
  const [open, setOpen] = useState(false)
  const t = today()
  return (
    <span className="pick-snooze">
      <button className="icon-btn" onClick={() => setOpen(!open)} aria-expanded={open} aria-label="Snooze" title="Snooze"><LineIcon name="clock" size={18} /></button>
      {open && <span className="pop" role="menu" onMouseLeave={() => setOpen(false)}>
        <button role="menuitem" onClick={() => { setOpen(false); onSnooze(addDays(t, 1)) }}>Tomorrow</button>
        <button role="menuitem" onClick={() => { setOpen(false); onSnooze(addDays(t, 3)) }}>In 3 days</button>
        <button role="menuitem" onClick={() => { setOpen(false); onSnooze(addDays(t, 7)) }}>In 1 week</button>
      </span>}
    </span>
  )
}

export function ItemRow({ item, i = 0, compact, first }: { item: Item; i?: number; compact?: boolean; first?: boolean }) {
  const { state, update, toast, go } = useApp()
  const [service, setService] = useState(false)
  const ref = today()
  const cur = state.settings.currency

  const pushed = item.kind === 'task' ? (state.tasks.find((y) => y.id === item.id)?.pushes?.length ?? 0) : 0
  const isFollow = item.key.startsWith('waiting:')
  const snooze = (until: string) => {
    if (isFollow) {
      // a follow-up reminder: move the follow-up date, not the task itself
      update((d) => { const x = d.tasks.find((y) => y.id === item.id); if (x?.waiting) x.waiting.followUp = until })
      toast(`Follow up on ${nice(until)}`)
      return
    }
    if (item.kind === 'task') {
      const cur0 = state.tasks.find((y) => y.id === item.id)
      if (cur0) { const n = snoozeTask(cur0, until); update((d) => { const i = d.tasks.findIndex((y) => y.id === item.id); if (i >= 0) d.tasks[i] = n }); toast(`Snoozed until ${nice(until)}`); offerAfterPush(n, { update, go, toast }); return }
    }
    update((d) => {
      const list = item.kind === 'task' ? d.tasks : item.kind === 'maintenance' ? d.schedules : item.kind === 'subscription' ? d.subscriptions : item.kind === 'income' ? d.incomes : null
      const x = list?.find((y) => y.id === item.id)
      if (x) x.snoozedUntil = until
    })
    toast(`Snoozed until ${nice(until)}`)
  }

  const done = () => {
    if (isFollow) {
      const prev = state.tasks.find((x) => x.id === item.id)?.waiting
      update((d) => { const x = d.tasks.find((y) => y.id === item.id); if (x) x.waiting = undefined })
      toast('Got it, back on your lists', () => update((d) => { const x = d.tasks.find((y) => y.id === item.id); if (x) x.waiting = prev }))
    } else if (item.kind === 'task') {
      update((d) => {
        const i = d.tasks.findIndex((t) => t.id === item.id)
        d.tasks[i] = completeTask(d.tasks[i], ref)
      })
      const t = state.tasks.find((x) => x.id === item.id)
      const nextMsg = t?.recurrence ? 'Done. Next occurrence scheduled.' : 'Marked done'
      const undo = () => update((d) => {
        const i = d.tasks.findIndex((x) => x.id === item.id)
        d.tasks[i] = undoComplete(d.tasks[i])
      })
      toast(nextMsg, undo)
      notifyDone(state.tasks, item.id, toast, undo)
    } else if (item.kind === 'maintenance') setService(true)
    else if (item.kind === 'subscription') {
      update((d) => {
        const i = d.subscriptions.findIndex((s) => s.id === item.id)
        const s = d.subscriptions[i]
        if (s.status === 'trial') {
          s.status = 'active'
          s.nextRenewal = s.trialEnds ?? s.nextRenewal
          s.trialEnds = undefined
        } else d.subscriptions[i] = renewSub(s, ref)
      })
      toast('Subscription updated')
    } else if (item.kind === 'income') {
      update((d) => { const i = d.incomes.findIndex((x) => x.id === item.id); d.incomes[i] = receiveIncome(d.incomes[i], ref) })
      toast('Income received')
    } else if (item.kind === 'budget') {
      go('money', item.id)
    } else if (item.kind === 'warranty') {
      update((d) => { d.settings.dismissedWarranty.push(item.id) })
      toast('Warranty reminder dismissed')
    }
  }

  const sub = item.kind === 'subscription' ? state.subscriptions.find((s) => s.id === item.id) : undefined
  const doneLabel = item.kind === 'maintenance' ? 'Record service' : item.kind === 'subscription' ? (sub?.status === 'trial' ? 'Keep' : 'Paid') : item.kind === 'warranty' ? 'Dismiss' : item.kind === 'income' ? 'Received' : item.kind === 'budget' ? 'View' : isFollow ? 'Got it' : 'Done'

  const task = item.kind === 'task' ? state.tasks.find((x) => x.id === item.id) : undefined
  const crit = task ? criticalTasks(state, ref).find((c) => c.task.id === task.id) : undefined
  const inBuffer = !!task && bufferState(task, ref) === 'buffer'
  const openItem = () => go(item.kind === 'task' ? 'tasks' : item.kind === 'subscription' || item.kind === 'income' || item.kind === 'budget' ? 'money' : 'assets', item.kind === 'maintenance' ? state.schedules.find((s) => s.id === item.id)?.assetId : item.id)
  if (compact) return (
    <div className={`pick st-${item.status}${first ? ' pick-first' : ''}`}>
      <span className="pick-art" aria-hidden><LineIcon name={item.kind === 'task' ? 'tasks' : KIND_ICON[item.kind]} size={18} /></span>
      <button className="pick-main linklike" onClick={openItem}>
        <span className="pick-title">{item.title}{item.priority === 'urgent' || item.priority === 'high' ? <span className="prio"> !</span> : null}{crit && <> <CritMark /></>}</span>
        <span className="pick-sub">{inBuffer ? <span className="warn-text">Buffer used</span> : item.status === 'overdue' ? <span className="neg">Overdue</span> : item.kind === 'task' && !isFollow ? 'Task' : item.detail}{item.amount !== undefined ? ` · ${money(item.amount, cur)}` : ''}{item.date ? ` · ${relative(item.date, ref)}` : ''}{pushed >= 2 ? <span className="psh-label"> · Pushed {pushed} times</span> : null}</span>
        {crit && <span className="crit-why">{crit.reasons[0]}</span>}
      </button>
      <span className="pick-acts">
        {item.kind !== 'warranty' && item.kind !== 'budget' && <PickSnooze onSnooze={snooze} />}
        <button className="icon-btn" onClick={done} aria-label={`${doneLabel}: ${item.title}`} title={doneLabel}><LineIcon name={item.kind === 'maintenance' ? 'wrench' : item.kind === 'budget' ? 'chevRight' : 'check'} size={18} /></button>
      </span>
      {service && <Suspense fallback={null}><RecordServiceModal scheduleId={item.id} onClose={() => setService(false)} /></Suspense>}
    </div>
  )
  return (
    <li className={`row row-${item.status} enter`} style={stagger(i)}>
      <span className="row-icon" aria-hidden><LineIcon name={KIND_ICON[item.kind]} size={20} /></span>
      <button className="row-main linklike" onClick={() => go(item.kind === 'task' ? 'tasks' : item.kind === 'subscription' || item.kind === 'income' || item.kind === 'budget' ? 'money' : 'assets', item.kind === 'maintenance' ? state.schedules.find((s) => s.id === item.id)?.assetId : item.id)}>
        <span className="row-title">{item.title}{item.priority === 'urgent' || item.priority === 'high' ? <span className="prio"> !</span> : null}</span>
        <span className="row-sub">
          {item.detail}{pushed >= 2 ? <span className="psh-label"> · Pushed {pushed} times</span> : null}
          {item.amount !== undefined ? ` · ${money(item.amount, cur)}` : ''}
          {item.date ? ` · ${relative(item.date, ref)}` : ''}
        </span>
      </button>
      {inBuffer ? <span className="pill wt-pill">Buffer used</span> : <Pill status={item.status} />}
      <span className="row-actions">
        <button className="btn primary sm" onClick={done}>{doneLabel}</button>
        {task && !isFollow && <Suspense fallback={null}><WaitingAction task={task} /></Suspense>}
        {sub?.status === 'trial' && (
          <button className="btn ghost sm" onClick={() => { update((d) => { const s = d.subscriptions.find((x) => x.id === item.id)!; s.status = 'cancelled'; s.cancelledAt = ref }); toast('Marked cancelled') }}>Cancel it</button>
        )}
        {item.kind !== 'warranty' && item.kind !== 'budget' && <SnoozeButtons onSnooze={snooze} />}
      </span>
      {service && <Suspense fallback={null}><RecordServiceModal scheduleId={item.id} onClose={() => setService(false)} /></Suspense>}
    </li>
  )
}

/* ---------- Shelves ---------- */

function Shelf({ title, count, action, children, grid, rows, empty }: { title: string; count?: number; action?: React.ReactNode; children?: React.ReactNode; grid?: boolean; rows?: number; empty?: React.ReactNode }) {
  const track = useRef<HTMLDivElement>(null)
  const [edge, setEdge] = useState({ start: true, end: false })
  const measure = () => {
    const el = track.current
    if (el) setEdge({ start: el.scrollLeft < 4, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 4 })
  }
  useEffect(measure, [children])
  const move = (dir: number) => track.current?.scrollBy({ left: dir * track.current.clientWidth * 0.9, behavior: 'smooth' })
  return (
    <section className="shelf enter">
      <div className="shelf-head">
        <h2 className="shelf-title">{title}{count !== undefined && <span className="shelf-count">{count}</span>}</h2>
        <span className="shelf-tools">
          {action}
          {!empty && !(edge.start && edge.end) && <>
            <button className="arrow" onClick={() => move(-1)} disabled={edge.start} aria-label={`Scroll ${title} back`}><LineIcon name="chevLeft" size={16} /></button>
            <button className="arrow" onClick={() => move(1)} disabled={edge.end} aria-label={`Scroll ${title} forward`}><LineIcon name="chevRight" size={16} /></button>
          </>}
        </span>
      </div>
      {empty ? <div className="shelf-empty">{empty}</div> : <div className={grid ? 'shelf-track picks' : 'shelf-track'} ref={track} onScroll={measure}
        style={grid ? { ['--rows' as string]: rows, ['--rows-sm' as string]: Math.min(4, Math.max(1, Array.isArray(children) ? children.length : 1)) } : undefined}>{children}</div>}
    </section>
  )
}

const dayNum = (d: string) => Number(d.slice(8, 10))
const dayName = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'short' })

export default function Home() {
  const { state, go, user, open } = useApp()
  const ref = today()
  const items = useMemo(() => allItems(state, ref), [state, ref])
  const attention = needsAttention(items, ref)
  const overdue = items.filter((i) => i.status === 'overdue').length
  const week = items.filter((i) => i.date && i.date >= ref && i.date <= addDays(ref, 7)).length
  const renewals = upcomingObligations(state, 30, ref).reduce((s, r) => s + r.amount, 0)
  const monthly = state.subscriptions.filter((s) => s.status === 'active' || s.status === 'trial').reduce((s, x) => s + monthlyEquivalent(x), 0)
  const cur = state.settings.currency
  const activeGoals = useMemo(() => (state.goals ?? []).filter((g) => !g.done).map((g) => ({ g, p: goalProgress(state, g, ref) })), [state, ref])
  const fmtM = (n: number) => money(n, cur)
  const month = periodRange('month', ref)
  const inc = incomeIn(state, month).reduce((t, e) => t + e.amount, 0)
  const out = spentIn(state, month).reduce((t, e) => t + e.amount, 0)
  const overall = state.budgets.find((b) => !b.categoryId && b.period === 'month')
  const ob = overall ? budgetInfo(state, overall, ref) : null
  const hour = new Date().getHours()
  const hello = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'

  const todayList = attention.filter((i) => i.status === 'overdue' || i.status === 'due' || i.date === ref)
  const rows = Math.min(4, Math.max(1, Math.ceil(todayList.length / 3)))
  const later = attention.filter((i) => !todayList.includes(i) && i.kind !== 'budget')
  const watch = state.budgets.map((b) => ({ b, info: budgetInfo(state, b, ref) }))
    .filter((x) => x.info.state !== 'ok' || paceOver(x.info, ref)).sort((x, y) => y.info.pct - x.info.pct).slice(0, 3)
  const plans = state.plans.map((p) => {
    const mine = state.tasks.filter((t) => t.planId === p.id && t.status !== 'archived')
    const done = mine.filter((t) => t.status === 'done' || t.history.some((h) => !h.skipped)).length
    return { p, done, total: mine.length }
  })
  const bills = useMemo(() => upcomingObligations(state, 30, ref), [state, ref])
  const nudge = useMemo(() => nudgeArea(state, ref), [state, ref])
  const [nudgeGone, setNudgeGone] = useState(() => { try { return !!localStorage.getItem('bal-nudge-' + ref) } catch { return false } })
  const [nudgeAdd, setNudgeAdd] = useState(false)

  return (
    <div className="page home">
      <section className="home-head enter">
        <div className="hh-text">
          <span className="kicker">{nice(ref, true)}</span>
          <h2>{hello}{user?.name ? `, ${user.name.split(' ')[0]}` : ''}</h2>
          <p className="muted">{overdue ? `${overdue} thing${overdue > 1 ? 's' : ''} overdue, ${week} due this week.` : week ? `${week} thing${week > 1 ? 's' : ''} due this week. You're on track.` : 'Nothing urgent. Enjoy your day.'} <button className="linklike home-summary-link" onClick={() => open?.({ kind: 'today' })}>Today's summary</button></p>
        </div>
      </section>

      <section className="home-quick enter" style={stagger(1)} aria-label="Quick add"><LazyQuickAdd compact /></section>
      <Suspense fallback={null}><WorkloadMeter /></Suspense>
      {inboxCount(state.tasks) > 0 && (
        <section className="inb-home enter" aria-label="Inbox">
          <span><b>Inbox:</b> {inboxCount(state.tasks)} to sort</span>
          <button className="btn ghost sm" onClick={() => go('tasks', 'inbox')}>Sort now</button>
        </section>
      )}

      {nudge && !nudgeGone && (
        <section className="bal-nudge enter" aria-label="Life area nudge">
          <span>{nudgeText(nudge)}</span>
          <button className="btn ghost sm" onClick={() => setNudgeAdd(true)}>Add a step</button>
          <button className="icon-btn" aria-label="Dismiss for today" onClick={() => { try { localStorage.setItem('bal-nudge-' + ref, '1') } catch { /* private mode */ } setNudgeGone(true) }}><LineIcon name="close" size={16} /></button>
        </section>
      )}
      {nudgeAdd && nudge && <Suspense fallback={null}><TaskFormLazy onClose={() => setNudgeAdd(false)} preset={{ areaId: nudge.areaId }} /></Suspense>}

      <div className="stat-strip enter" style={stagger(1)} role="region" aria-label="This month at a glance" tabIndex={0}>
        <div className="ss"><span>Income this month</span><b><AnimatedNumber value={inc} format={fmtM} /></b></div>
        <div className="ss"><span>Spent this month</span><b><AnimatedNumber value={out} format={fmtM} /></b></div>
        <div className="ss"><span>{inc - out >= 0 ? 'Left' : 'Over'}</span><b><AnimatedNumber value={Math.abs(inc - out)} format={fmtM} /></b></div>
        <div className="ss"><span>Renewals, 30 days</span><b><AnimatedNumber value={renewals} format={fmtM} /></b></div>
        <div className="ss"><span>Subscriptions / month</span><b><AnimatedNumber value={Math.round(monthly)} format={fmtM} /></b></div>
        {ob && overall && (
          <button className="ss ss-ring linklike" onClick={() => go('money', overall.id)} aria-label="Open monthly budget">
            <Ring pct={ob.pct} size={40} stroke={4} tone={ob.pct > 1 ? 'over' : 'light'} />
            <span className="ss-ring-text"><span>{Math.round(ob.pct * 100)}% of budget</span><b>{ob.left >= 0 ? `${fmtM(Math.round(ob.perDay))}/day left` : 'Over budget'}</b></span>
          </button>
        )}
      </div>

      {activeGoals.length > 0 && (
        <section className="shelf enter" style={stagger(2)}>
          <div className="shelf-head"><h2 className="shelf-title">Goals</h2><span className="shelf-tools"><button className="linklike shelf-link" onClick={() => go('track', 'goals')}>See all</button></span></div>
          {activeGoals.slice(0, 3).map(({ g, p }) => (
            <button key={g.id} className="goal-shelf-row linklike" onClick={() => go('track', g.id)}>
              <span className="watch-name"><span className="goal-chip"><i style={{ background: g.color }} />{g.name}</span></span>
              <span className="watch-left">{Math.round(p.overall * 100)}%</span>
              <Progress pct={p.overall} />
            </button>
          ))}
        </section>
      )}

      {watch.length > 0 && (
        <section className="shelf enter watch-shelf" style={stagger(2)}>
          <div className="shelf-head"><h2 className="shelf-title">Budgets to watch</h2></div>
          {watch.map(({ b, info }) => (
            <button key={b.id} className="watch-row linklike" onClick={() => go('money', 'budgets')}>
              <span className="watch-name">{b.name}</span>
              <Progress pct={info.pct} tone={info.state === 'over' ? 'over' : 'warn'} />
              <span className={info.left < 0 ? 'watch-left neg' : 'watch-left'}>{info.left >= 0 ? `${fmtM(info.left)} left` : `${fmtM(-info.left)} over`}</span>
            </button>
          ))}
        </section>
      )}

      <>
          <Shelf title="Today" count={todayList.length} grid rows={rows} action={<button className="linklike shelf-link" onClick={() => go('tasks')}>All tasks</button>}
            empty={todayList.length ? undefined : <Empty place="home-today" action={{ onClick: () => window.dispatchEvent(new CustomEvent('remember:add', { detail: 'task' })) }} />}>
            {todayList.map((i, k) => <ItemRow key={i.key} item={i} compact first={k < rows} />)}
          </Shelf>

          {later.length > 0 && (
            <Shelf title="Due this week" count={later.length}>
              {later.map((i) => <ItemCard key={i.key} item={i} />)}
            </Shelf>
          )}

          {plans.length > 0 && (
            <Shelf title="Active plans" count={plans.length} action={<button className="linklike shelf-link" onClick={() => go('tasks', 'plans')}>Manage</button>}>
              {plans.map(({ p, done, total }) => (
                <button key={p.id} className={`tile plan-tile ${p.paused ? 'paused' : ''}`} onClick={() => go('tasks', 'plans')}>
                  <span className="tile-art"><Ring pct={total ? done / total : 0} size={64} stroke={5} tone="light"><b>{total ? Math.round((done / total) * 100) : 0}%</b></Ring></span>
                  <b className="tile-title">{p.name}</b>
                  <span className="tile-sub">{p.paused ? 'Paused' : `${done} of ${total} done`}</span>
                </button>
              ))}
            </Shelf>
          )}

          {bills.length > 0 && (
            <Shelf title="Bills coming up" count={bills.length} action={<button className="linklike shelf-link" onClick={() => go('money', 'bills')}>All bills</button>}>
              {bills.map((b, k) => (
                <button key={b.label + b.date + k} className="tile bill-tile" onClick={() => go('money', 'bills')}>
                  <span className="tile-art date-art"><b>{dayNum(b.date)}</b><small>{dayName(b.date)}</small></span>
                  <b className="tile-title">{b.label}</b>
                  <span className="tile-sub">{fmtM(b.amount)} · {relative(b.date, ref)}</span>
                </button>
              ))}
            </Shelf>
          )}

          {(state.plans.length > 0 || state.tasks.some((t) => t.dueTime && t.status === 'active')) && <HealthCard />}
      </>
    </div>
  )
}

function ItemCard({ item }: { item: Item }) {
  const { state, go } = useApp()
  const ref = today()
  const target = item.kind === 'task' ? 'tasks' : item.kind === 'subscription' || item.kind === 'income' || item.kind === 'budget' ? 'money' : 'assets'
  const focusId = item.kind === 'maintenance' ? state.schedules.find((s) => s.id === item.id)?.assetId : item.id
  const t = item.kind === 'task' ? state.tasks.find((x) => x.id === item.id) : undefined
  const inBuffer = !!t && bufferState(t, ref) === 'buffer'
  return (
    <button className={`tile item-tile st-${item.status}`} onClick={() => go(target, focusId)}>
      <span className="tile-art date-art">{item.date ? <><b>{dayNum(item.date)}</b><small>{dayName(item.date)}</small></> : <LineIcon name={KIND_ICON[item.kind]} size={22} />}</span>
      <b className="tile-title">{item.title}</b>
      <span className="tile-sub">{inBuffer ? <span className="warn-text">Buffer used · </span> : null}{item.detail}{item.amount !== undefined ? ` · ${money(item.amount, state.settings.currency)}` : ''}{item.date ? ` · ${relative(item.date, ref)}` : ''}</span>
    </button>
  )
}
