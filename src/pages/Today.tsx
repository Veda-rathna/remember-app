// Full morning summary: the day, money this month, budgets, renewals and the nearest goal in one sheet.
import { notifyDone } from '../lib/blocking'
import './Today.css'
import { useMemo, useRef } from 'react'
import { dailyBrief } from '../lib/brief'
import { addDays, nice, today } from '../lib/dates'
import { completeTask } from '../lib/engine'
import { checkIn } from '../lib/habits'
import { niceTime } from '../lib/schedule'
import { moveTask } from '../lib/taskflow'
import { offerAfterPush } from '../PushOffer'
import { Layer, LineIcon, money, useApp, useDialog, useExitAnimation } from '../ui'

export const SEEN_KEY = 'remember.todaySeen'

function greeting(h: number) { return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening' }

export default function Today({ onClose }: { onClose: () => void }) {
  const { state, update, go, toast } = useApp()
  const ref = today()
  const b = useMemo(() => dailyBrief(state, ref), [state, ref])
  const sheet = useRef<HTMLDivElement>(null)
  const back = useRef<HTMLDivElement>(null)
  useDialog(sheet, onClose)
  useExitAnimation(back)
  try { localStorage.setItem(SEEN_KEY, ref) } catch { /* ignore */ }
  const cur = state.settings.currency
  const m = b.money
  const tasksById = new Map(state.tasks.map((t) => [t.id, t]))
  const finish = (id: string) => { update((d) => { const i = d.tasks.findIndex((t) => t.id === id); if (i >= 0) d.tasks[i] = completeTask(d.tasks[i], ref) }); toast('Marked done'); notifyDone(state.tasks, id, toast) }
  const tomorrow = (id: string) => { const cur = tasksById.get(id); if (!cur) return; const n = moveTask(cur, addDays(ref, 1), 'tomorrow'); update((d) => { const i = d.tasks.findIndex((x) => x.id === id); if (i >= 0) d.tasks[i] = n }); toast('Moved to tomorrow'); offerAfterPush(n, { update, go, toast }) }
  const canMove = (id: string) => { const t = tasksById.get(id); return !!t && !t.recurrence }
  const timed = b.timed.filter((t) => !t.done)
  const due = b.dueToday.filter((t) => !t.done)
  const habits = (state.habits ?? []).filter((h) => b.habitsLeft.some((x) => x.id === h.id))
  const bills = b.bills.filter((x) => x.date <= addDays(ref, 7))
  const billTotal = bills.reduce((n, x) => n + x.amount, 0)
  const showMoney = state.settings.briefMoney !== false && (m.hasIncome || m.spent > 0 || m.billsLeft > 0)
  const go2 = (...a: Parameters<typeof go>) => { onClose(); go(...a) }
  const row = (id: string, title: string, sub: string, move: boolean) => (
    <li key={id + sub} className="td-row">
      <span className="td-text"><b>{title}</b>{sub && <small>{sub}</small>}</span>
      {move && <button className="btn ghost sm" onClick={() => tomorrow(id)}>Tomorrow</button>}
      <button className="btn sm" onClick={() => finish(id)} aria-label={`Mark ${title} done`}>Done</button>
    </li>
  )
  const nothing = !timed.length && !due.length && !b.overdue.length && !bills.length && !habits.length && !showMoney && !b.budgets.length && !b.renewals.length && !b.goal
  return (
    <Layer>
      <div className="backdrop td-back" ref={back} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
        <div className="td-sheet" role="dialog" aria-modal="true" aria-label="Your day" ref={sheet} tabIndex={-1}>
          <header className="td-head">
            <div><h2>{greeting(new Date().getHours())}</h2><p className="muted">{nice(ref, true)}</p></div>
            <button className="icon-btn" onClick={onClose} aria-label="Close"><LineIcon name="close" size={20} /></button>
          </header>
          <div className="td-body">
            {nothing && <p className="muted">Nothing planned. A good day to get ahead.</p>}
            {timed.length > 0 && <section className="td-block"><h3>Scheduled</h3>
              <ul>{timed.map((t) => row(t.id, t.title, niceTime(t.time), false))}</ul></section>}
            {(due.length > 0 || b.overdue.length > 0) && <section className="td-block"><h3>Due and overdue</h3>
              <ul>
                {b.overdue.map((t) => row(t.id, t.title, `Overdue since ${nice(t.date)}`, canMove(t.id)))}
                {due.map((t) => row(t.id, t.title, 'Due today', canMove(t.id)))}
              </ul></section>}
            {bills.length > 0 && <section className="td-block"><h3>Bills in the next 7 days <span className="td-total">{money(billTotal, cur)}</span></h3>
              <ul>{bills.map((x, k) => (
                <li key={x.id + x.date + k} className="td-row">
                  <span className="td-text"><b>{x.label}</b><small>{x.date === ref ? 'Today' : nice(x.date)}{x.autopay ? ' · Autopay' : ''}</small></span>
                  <span className="td-amt">{money(x.amount, cur)}</span>
                </li>))}</ul>
              <button className="linklike small" onClick={() => go2('money', 'bills')}>Open bills</button></section>}
            {habits.length > 0 && <section className="td-block"><h3>Habits</h3>
              <div className="td-chips">{habits.map((h) => (
                <button key={h.id} className="bchip habit" title="Tap to check in" onClick={() => update((d) => { const i = d.habits.findIndex((x) => x.id === h.id); if (i >= 0) d.habits[i] = checkIn(d.habits[i], ref) })}>
                  <LineIcon name="flame" size={16} />{h.name}</button>))}</div></section>}
            {showMoney && <section className="td-block"><h3>Money this month</h3>
              {m.hasIncome ? <p className="td-big">{money(m.left, cur)}<small> left</small></p> : <p className="td-big">{money(m.spent, cur)}<small> spent</small></p>}
              <dl className="td-stats">
                {m.hasIncome && <div><dt>Income</dt><dd>{money(m.income, cur)}</dd></div>}
                <div><dt>Spent</dt><dd>{money(m.spent, cur)}</dd></div>
                <div><dt>Bills to pay</dt><dd>{money(m.billsLeft, cur)}</dd></div>
              </dl>
              {m.perDay !== undefined && <p className="muted td-day">{money(Math.round(m.perDay), cur)} a day to stay on budget</p>}</section>}
            {b.budgets.length > 0 && <section className="td-block"><h3>Budgets near the limit</h3>
              <ul>{b.budgets.map((x) => (
                <li key={x.id} className="td-bud">
                  <span className="td-text"><b>{x.name}</b><small>{x.left >= 0 ? `${money(x.left, cur)} left` : `${money(-x.left, cur)} over`}{x.state === 'pace' ? ' · on pace to run over' : ''}</small></span>
                  <span className="td-bar" aria-label={`${x.pct}% used`}><i className={x.state} style={{ width: `${Math.min(100, x.pct)}%` }} /></span>
                </li>))}</ul></section>}
            {b.renewals.length > 0 && <section className="td-block"><h3>Renewals soon</h3>
              <ul>{b.renewals.map((r) => (
                <li key={r.id} className="td-row"><span className="td-text"><b>{r.title}</b>
                  <small>{r.days < 0 ? `Expired ${nice(r.expires)}` : r.days === 0 ? 'Expires today' : `Expires in ${r.days} day${r.days === 1 ? '' : 's'} · ${nice(r.expires)}`}</small></span></li>))}</ul></section>}
            {b.goal && <section className="td-block"><h3>Goal</h3>
              <button className="td-goal" onClick={() => go2('track', b.goal!.id)}>
                <svg viewBox="0 0 36 36" aria-hidden><circle cx="18" cy="18" r="15" className="td-ring-bg" /><circle cx="18" cy="18" r="15" className="td-ring" strokeDasharray={`${Math.round(Math.min(1, b.goal.overall) * 94.2)} 94.2`} /></svg>
                <span className="td-text"><b>{b.goal.name}</b><small>{Math.round(b.goal.overall * 100)}% there</small></span>
              </button></section>}
          </div>
          <footer className="td-foot"><button className="btn primary" onClick={onClose}>Close</button></footer>
        </div>
      </div>
    </Layer>
  )
}
