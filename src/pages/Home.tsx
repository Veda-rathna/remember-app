import { lazy, Suspense, useMemo, useState } from 'react'
import { addDays, nice, relative, today } from '../lib/dates'
import { allItems, completeTask, monthlyEquivalent, needsAttention, renewSub, undoComplete, upcomingObligations, type Item } from '../lib/engine'
import { AnimatedNumber, Empty, LineIcon, type LineName, Pill, Ring, money, stagger, useApp } from '../ui'
import { budgetInfo, incomeIn, periodRange, receiveIncome, spentIn } from '../lib/finance'
import BriefCard from './Brief'
import { sampleState } from '../lib/store'
import { scheduleHealth, type Health } from '../lib/schedule'
import { Modal } from '../ui'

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

const KIND_ICON: Record<Item['kind'], LineName> = { task: 'check', maintenance: 'wrench', subscription: 'repeat', warranty: 'shield', income: 'income', budget: 'chart' }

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

export function ItemRow({ item, i = 0 }: { item: Item; i?: number }) {
  const { state, update, toast, go } = useApp()
  const [service, setService] = useState(false)
  const ref = today()
  const cur = state.settings.currency

  const snooze = (until: string) => {
    update((d) => {
      const list = item.kind === 'task' ? d.tasks : item.kind === 'maintenance' ? d.schedules : item.kind === 'subscription' ? d.subscriptions : item.kind === 'income' ? d.incomes : null
      const x = list?.find((y) => y.id === item.id)
      if (x) x.snoozedUntil = until
    })
    toast(`Snoozed until ${nice(until)}`)
  }

  const done = () => {
    if (item.kind === 'task') {
      update((d) => {
        const i = d.tasks.findIndex((t) => t.id === item.id)
        d.tasks[i] = completeTask(d.tasks[i], ref)
      })
      const t = state.tasks.find((x) => x.id === item.id)
      const nextMsg = t?.recurrence ? 'Done. Next occurrence scheduled.' : 'Marked done'
      toast(nextMsg, () => update((d) => {
        const i = d.tasks.findIndex((x) => x.id === item.id)
        d.tasks[i] = undoComplete(d.tasks[i])
      }))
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
  const doneLabel = item.kind === 'maintenance' ? 'Record service' : item.kind === 'subscription' ? (sub?.status === 'trial' ? 'Keep' : 'Paid') : item.kind === 'warranty' ? 'Dismiss' : item.kind === 'income' ? 'Received' : item.kind === 'budget' ? 'View' : 'Done'

  return (
    <li className={`row row-${item.status} enter`} style={stagger(i)}>
      <span className="row-icon" aria-hidden><LineIcon name={KIND_ICON[item.kind]} size={20} /></span>
      <button className="row-main linklike" onClick={() => go(item.kind === 'task' ? 'tasks' : item.kind === 'subscription' || item.kind === 'income' || item.kind === 'budget' ? 'money' : 'assets', item.kind === 'maintenance' ? state.schedules.find((s) => s.id === item.id)?.assetId : item.id)}>
        <span className="row-title">{item.title}{item.priority === 'urgent' || item.priority === 'high' ? <span className="prio"> !</span> : null}</span>
        <span className="row-sub">
          {item.detail}
          {item.amount !== undefined ? ` · ${money(item.amount, cur)}` : ''}
          {item.date ? ` · ${relative(item.date, ref)}` : ''}
        </span>
      </button>
      <Pill status={item.status} />
      <span className="row-actions">
        <button className="btn primary sm" onClick={done}>{doneLabel}</button>
        {sub?.status === 'trial' && (
          <button className="btn ghost sm" onClick={() => { update((d) => { const s = d.subscriptions.find((x) => x.id === item.id)!; s.status = 'cancelled'; s.cancelledAt = ref }); toast('Marked cancelled') }}>Cancel it</button>
        )}
        {item.kind !== 'warranty' && item.kind !== 'budget' && <SnoozeButtons onSnooze={snooze} />}
      </span>
      {service && <Suspense fallback={null}><RecordServiceModal scheduleId={item.id} onClose={() => setService(false)} /></Suspense>}
    </li>
  )
}

export default function Home() {
  const { state, replace, update, go } = useApp()
  const ref = today()
  const items = useMemo(() => allItems(state, ref), [state, ref])
  const attention = needsAttention(items, ref)
  const overdue = items.filter((i) => i.status === 'overdue').length
  const week = items.filter((i) => i.date && i.date >= ref && i.date <= addDays(ref, 7)).length
  const renewals = upcomingObligations(state, 30, ref).reduce((s, r) => s + r.amount, 0)
  const monthly = state.subscriptions.filter((s) => s.status === 'active' || s.status === 'trial').reduce((s, x) => s + monthlyEquivalent(x), 0)
  const cur = state.settings.currency
  const fmtM = (n: number) => money(n, cur)
  const empty = !state.tasks.length && !state.assets.length && !state.subscriptions.length && !state.incomes.length
  const month = periodRange('month', ref)
  const inc = incomeIn(state, month).reduce((t, e) => t + e.amount, 0)
  const out = spentIn(state, month).reduce((t, e) => t + e.amount, 0)
  const overall = state.budgets.find((b) => !b.categoryId && b.period === 'month')
  const ob = overall ? budgetInfo(state, overall, ref) : null
  const hour = new Date().getHours()
  const hello = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'

  const groups: [string, Item[]][] = [
    ['Overdue', attention.filter((i) => i.status === 'overdue')],
    ['Today', attention.filter((i) => i.status === 'due' || (i.status !== 'overdue' && i.date === ref))],
    ['Coming up', attention.filter((i) => i.status !== 'overdue' && i.status !== 'due' && i.date !== ref)],
  ]
  const budgetAlerts = items.filter((i) => i.kind === 'budget')
  let n = 0

  return (
    <div className="page">
      <section className="hero enter">
        <div className="hero-text">
          <span className="hero-date">{nice(ref, true)}</span>
          <h2>{hello}</h2>
          <p>{overdue ? `${overdue} thing${overdue > 1 ? 's' : ''} overdue, ${week} due this week.` : week ? `${week} thing${week > 1 ? 's' : ''} due this week. You're on track.` : 'Nothing urgent. Enjoy your day.'}</p>
          <div className="hero-money">
            <div><span>Income this month</span><b><AnimatedNumber value={inc} format={fmtM} /></b></div>
            <div><span>Spent this month</span><b><AnimatedNumber value={out} format={fmtM} /></b></div>
            <div><span>{inc - out >= 0 ? 'Left' : 'Over'}</span><b><AnimatedNumber value={Math.abs(inc - out)} format={fmtM} /></b></div>
          </div>
        </div>
        {ob && overall && (
          <button className="hero-ring linklike" onClick={() => go('money', overall.id)} aria-label="Open monthly budget">
            <Ring pct={ob.pct} size={128} stroke={12} tone="light"><b>{Math.round(ob.pct * 100)}%</b><small>of budget</small></Ring>
            <span>{ob.left >= 0 ? `${fmtM(Math.round(ob.perDay))}/day left` : 'Over budget'}</span>
          </button>
        )}
      </section>

      {!(empty && !state.settings.onboarded) && <BriefCard />}

      <div className="quick">
        <button className="quick-btn enter" style={stagger(0)} onClick={() => window.dispatchEvent(new CustomEvent('remember:add', { detail: 'expense' }))}><span><LineIcon name="receipt" /></span>Expense</button>
        <button className="quick-btn enter" style={stagger(1)} onClick={() => window.dispatchEvent(new CustomEvent('remember:add', { detail: 'income' }))}><span><LineIcon name="income" /></span>Income</button>
        <button className="quick-btn enter" style={stagger(2)} onClick={() => window.dispatchEvent(new CustomEvent('remember:add', { detail: 'task' }))}><span><LineIcon name="tasks" /></span>Task</button>
        <button className="quick-btn enter" style={stagger(3)} onClick={() => go('assets')}><span><LineIcon name="assets" /></span>Reading</button>
        <button className="quick-btn enter" style={stagger(4)} onClick={() => window.dispatchEvent(new CustomEvent('remember:add', { detail: 'import' }))}><span><LineIcon name="scroll" /></span>Plan</button>
      </div>

      <div className="cards">
        <div className={`card stat lift enter ${overdue ? 'tint-bad' : ''}`} style={stagger(1)}><span className="stat-label">Overdue</span><span className="stat-n"><AnimatedNumber value={overdue} format={String} /></span></div>
        <div className="card stat lift enter" style={stagger(2)}><span className="stat-label">Due in 7 days</span><span className="stat-n"><AnimatedNumber value={week} format={String} /></span></div>
        <div className="card stat lift enter" style={stagger(3)}><span className="stat-label">Renewals, next 30 days</span><span className="stat-n"><AnimatedNumber value={renewals} format={fmtM} /></span></div>
        <div className="card stat lift enter" style={stagger(4)}><span className="stat-label">Subscriptions / month</span><span className="stat-n"><AnimatedNumber value={Math.round(monthly)} format={fmtM} /></span></div>
      </div>

      {(state.plans.length > 0 || state.tasks.some((t) => t.dueTime && t.status === 'active')) && <HealthCard />}

      {budgetAlerts.length > 0 && (
        <div className="alerts">
          {budgetAlerts.map((b, k) => (
            <button key={b.key} className={`alert alert-${b.status} enter`} style={stagger(k)} onClick={() => go('money', b.id)}><LineIcon name="chart" size={18} /><span>{b.title} <span className="muted">· {b.detail}</span></span></button>
          ))}
        </div>
      )}

      {empty && !state.settings.onboarded ? (
        <Empty title="Welcome to Remember">
          <p>Track your salary and spending, budgets, a bike's oil change by kilometres, insurance renewals, subscriptions, bills and everyday tasks. Use the <b>+</b> button to start.</p>
          <p>
            <button className="btn primary" onClick={() => replace(sampleState())}>Show me with sample data</button>{' '}
            <button className="btn ghost" onClick={() => update((d) => { d.settings.onboarded = true })}>Start empty</button>
          </p>
          <p className="hint">Your data stays on this device. Use More → Settings → Backup to save a copy.</p>
        </Empty>
      ) : attention.length === 0 ? (
        <Empty title="All clear">
          <p>Nothing needs you in the next 7 days.</p>
        </Empty>
      ) : (
        groups.map(([label, list]) => list.length ? (
          <section key={label}>
            <h2 className="section-title">{label} <span className="count">{list.length}</span></h2>
            <ul className="list">{list.map((i) => <ItemRow key={i.key} item={i} i={n++} />)}</ul>
          </section>
        ) : null)
      )}
    </div>
  )
}
