import { useMemo, useState } from 'react'
import { addDays, nice, relative, today } from '../lib/dates'
import { allItems, completeTask, monthlyEquivalent, needsAttention, renewSub, undoComplete, upcomingObligations, type Item } from '../lib/engine'
import { Empty, Pill, money, useApp } from '../ui'
import { RecordServiceModal } from './Assets'
import { sampleState } from '../lib/store'

const KIND_ICON: Record<Item['kind'], string> = { task: '✓', maintenance: '🔧', subscription: '↻', warranty: '🛡' }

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

export function ItemRow({ item }: { item: Item }) {
  const { state, update, toast, go } = useApp()
  const [service, setService] = useState(false)
  const ref = today()
  const cur = state.settings.currency

  const snooze = (until: string) => {
    update((d) => {
      const list = item.kind === 'task' ? d.tasks : item.kind === 'maintenance' ? d.schedules : item.kind === 'subscription' ? d.subscriptions : null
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
    } else if (item.kind === 'warranty') {
      update((d) => { d.settings.dismissedWarranty.push(item.id) })
      toast('Warranty reminder dismissed')
    }
  }

  const sub = item.kind === 'subscription' ? state.subscriptions.find((s) => s.id === item.id) : undefined
  const doneLabel = item.kind === 'maintenance' ? 'Record service' : item.kind === 'subscription' ? (sub?.status === 'trial' ? 'Keep' : 'Paid') : item.kind === 'warranty' ? 'Dismiss' : 'Done'

  return (
    <li className={`row row-${item.status}`}>
      <span className="row-icon" aria-hidden>{KIND_ICON[item.kind]}</span>
      <button className="row-main linklike" onClick={() => go(item.kind === 'task' ? 'tasks' : item.kind === 'subscription' ? 'money' : 'assets', item.kind === 'maintenance' ? state.schedules.find((s) => s.id === item.id)?.assetId : item.id)}>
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
        {item.kind !== 'warranty' && <SnoozeButtons onSnooze={snooze} />}
      </span>
      {service && <RecordServiceModal scheduleId={item.id} onClose={() => setService(false)} />}
    </li>
  )
}

export default function Home() {
  const { state, replace, update } = useApp()
  const ref = today()
  const items = useMemo(() => allItems(state, ref), [state, ref])
  const attention = needsAttention(items, ref)
  const overdue = items.filter((i) => i.status === 'overdue').length
  const week = items.filter((i) => i.date && i.date >= ref && i.date <= addDays(ref, 7)).length
  const renewals = upcomingObligations(state, 30, ref).reduce((s, r) => s + r.amount, 0)
  const monthly = state.subscriptions.filter((s) => s.status === 'active' || s.status === 'trial').reduce((s, x) => s + monthlyEquivalent(x), 0)
  const cur = state.settings.currency
  const empty = !state.tasks.length && !state.assets.length && !state.subscriptions.length

  const groups: [string, Item[]][] = [
    ['Overdue', attention.filter((i) => i.status === 'overdue')],
    ['Today', attention.filter((i) => i.status === 'due' || (i.status !== 'overdue' && i.date === ref))],
    ['Coming up', attention.filter((i) => i.status !== 'overdue' && i.status !== 'due' && i.date !== ref)],
  ]

  return (
    <div className="page">
      <p className="date-line">Today is {nice(ref, true)}</p>
      <div className="cards">
        <div className={`card stat ${overdue ? 'stat-bad' : ''}`}><span className="stat-n">{overdue}</span><span>Overdue</span></div>
        <div className="card stat"><span className="stat-n">{week}</span><span>Due in 7 days</span></div>
        <div className="card stat"><span className="stat-n">{money(renewals, cur)}</span><span>Renewals, next 30 days</span></div>
        <div className="card stat"><span className="stat-n">{money(Math.round(monthly), cur)}</span><span>Subscriptions per month</span></div>
      </div>

      {empty && !state.settings.onboarded ? (
        <Empty title="Welcome to Remember">
          <p>Add the things you need to keep track of: a bike's oil change by kilometres, your insurance renewal, subscriptions, bills and everyday tasks. Use the <b>+ Add</b> button to start.</p>
          <p>
            <button className="btn primary" onClick={() => replace(sampleState())}>Show me with sample data</button>{' '}
            <button className="btn ghost" onClick={() => update((d) => { d.settings.onboarded = true })}>Start empty</button>
          </p>
          <p className="hint">Your data stays on this device. Use More → Backup to save a copy.</p>
        </Empty>
      ) : attention.length === 0 ? (
        <Empty title="All clear">
          <p>Nothing needs you in the next 7 days.</p>
        </Empty>
      ) : (
        groups.map(([label, list]) => list.length ? (
          <section key={label}>
            <h2 className="section-title">{label} <span className="count">{list.length}</span></h2>
            <ul className="list">{list.map((i) => <ItemRow key={i.key} item={i} />)}</ul>
          </section>
        ) : null)
      )}
    </div>
  )
}
