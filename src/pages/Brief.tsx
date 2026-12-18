// Daily brief on Home: the morning plan, or after 5 PM, what is left today.
import { notifyDone } from '../lib/blocking'
import { useMemo, useState } from 'react'
import { dailyBrief } from '../lib/brief'
import { nice, today } from '../lib/dates'
import { completeTask } from '../lib/engine'
import { checkIn } from '../lib/habits'
import { niceTime } from '../lib/schedule'
import { LineIcon, money, useApp } from '../ui'

export default function BriefCard() {
  const { state, update, go, open, toast } = useApp()
  const now = new Date()
  const ref = today(now)
  const nowMin = now.getHours() * 60 + now.getMinutes()
  const b = useMemo(() => dailyBrief(state, ref), [state, ref])
  const evening = nowMin >= 17 * 60
  const [more, setMore] = useState(false)
  const timed = evening ? b.timed.filter((t) => !t.done && (t.end ?? 0) > nowMin) : b.timed
  const due = b.dueToday.filter((t) => !t.done)
  const total = b.timed.length + b.dueToday.length
  const done = b.timed.filter((t) => t.done).length + b.dueToday.filter((t) => t.done).length
  const cur = state.settings.currency
  const finish = (id: string) => { update((d) => { const i = d.tasks.findIndex((t) => t.id === id); if (i >= 0) d.tasks[i] = completeTask(d.tasks[i], ref) }); toast('Marked done'); notifyDone(state.tasks, id, toast) }
  const shown = more ? timed : timed.slice(0, 4)
  const seen = (() => { try { return localStorage.getItem('remember.todaySeen') === ref } catch { return false } })()
  const left = timed.filter((t) => !t.done).length + due.length + b.overdue.length
  const m = b.money
  const showMoney = state.settings.briefMoney !== false && m.hasIncome
  const nothing = !timed.length && !due.length && !b.overdue.length && !b.habitsLeft.length
  if (seen && !evening) {
    return (
      <section className="card brief brief-compact enter" aria-label="Your day">
        <span className="brief-kicker">Your day</span>
        <span className="brief-meta">{left} left{showMoney ? ` · ${money(m.left, cur)} left this month` : ''}</span>
        <button className="linklike small" onClick={() => open?.({ kind: 'today' })}>Full summary</button>
      </section>
    )
  }
  return (
    <section className="card brief enter" aria-label={evening ? "What's left today" : 'Your day'}>
      <div className="brief-head">
        <div className="brief-title">
          <span className="brief-kicker">{evening ? "What's left today" : 'Your day'}</span>
          {(total > 0 || b.focusMin > 0) && <span className="brief-meta">{total ? `${done} of ${total} done` : ''}{total && b.focusMin ? ' · ' : ''}{b.focusMin ? `${b.focusMin} min focus` : ''}</span>}
        </div>
      </div>
      {nothing ? <p className="muted brief-empty">{evening ? 'All done for today. Rest well.' : 'Nothing planned yet. Pick something from your tasks.'}</p> : (
        <>
          {shown.length > 0 && <div className="brief-sec">
            <h3 className="brief-sub">Schedule</h3>
            <ul className="brief-time brief-rows">
              {shown.map((t) => (
                <li key={t.id + t.time} className={`br-row ${t.done ? 'done' : (t.end ?? 0) <= nowMin ? 'past' : ''}`}>
                  <span className="br-lead">{niceTime(t.time)}</span><span className="bt-title"><span className="bt-text">{t.title}</span></span>
                  <span className="br-trail">{!t.done && <button className="icon-btn" aria-label={`Mark ${t.title} done`} onClick={() => finish(t.id)}><LineIcon name="check" size={18} /></button>}</span>
                </li>
              ))}
              {timed.length > 4 && <li className="br-more"><button className="linklike small" onClick={() => setMore(!more)}>{more ? 'Show less' : `${timed.length - 4} more`}</button></li>}
            </ul>
          </div>}
          {(due.length > 0 || b.overdue.length > 0) && <div className="brief-sec">
            <h3 className="brief-sub">Tasks</h3>
            <ul className="brief-time brief-rows">
              {due.length > 0 && <li><button type="button" className="br-row br-link" onClick={() => go('tasks')}>
                <span className="br-lead" aria-hidden><LineIcon name="tasks" size={16} /></span><span className="bt-title"><span className="bt-text">{due.length} due today</span></span>
                <span className="br-trail" aria-hidden><LineIcon name="chevRight" size={16} /></span>
              </button></li>}
              {b.overdue.length > 0 && <li><button type="button" className="br-row br-link bad" onClick={() => open?.({ kind: 'autoplan', taskIds: b.overdue.map((o) => o.id), days: 3 })}>
                <span className="br-lead" aria-hidden><LineIcon name="warn" size={16} /></span><span className="bt-title"><span className="bt-text">{b.overdue.length} overdue</span><small>Plan them into the next 3 days</small></span>
                <span className="br-trail" aria-hidden><LineIcon name="chevRight" size={16} /></span>
              </button></li>}
            </ul>
          </div>}
          {b.habitsLeft.length > 0 && <div className="brief-sec">
            <h3 className="brief-sub">Habits left</h3>
            <ul className="brief-time brief-rows">
              {b.habitsLeft.slice(0, 3).map((h) => (
                <li key={h.id} className="br-row">
                  <span className="br-lead" aria-hidden><LineIcon name="flame" size={16} /></span><span className="bt-title"><span className="bt-text">{h.name}</span></span>
                  <span className="br-trail"><button className="icon-btn" aria-label={`Check in ${h.name}`} title="Check in" onClick={() => update((d) => { const i = d.habits.findIndex((x) => x.id === h.id); if (i >= 0) d.habits[i] = checkIn(d.habits[i], ref) })}><LineIcon name="check" size={18} /></button></span>
                </li>
              ))}
              {b.habitsLeft.length > 3 && <li className="br-more"><button className="linklike small" onClick={() => go('track')}>{b.habitsLeft.length - 3} more</button></li>}
            </ul>
          </div>}
        </>
      )}
      {!evening && b.bills.length > 0 && <div className="brief-sec">
        <h3 className="brief-sub">Bills this week</h3>
        <ul className="brief-time brief-rows">
          {b.bills.slice(0, 3).map((x, i) => (
            <li key={x.label + x.date + i} className="br-row">
              <span className="br-lead">{x.date === ref ? 'Today' : nice(x.date)}</span>
              <span className="bt-title"><span className="bt-text">{x.label}</span>{x.autopay && <small>Autopay</small>}</span>
              <span className="br-trail"><span className="br-amt">{money(x.amount, cur)}</span></span>
            </li>
          ))}
          {b.bills.length > 3 && <li className="br-more"><button className="linklike small" onClick={() => go('money', 'bills')}>{b.bills.length - 3} more</button></li>}
        </ul>
      </div>}
      <button className="btn ghost sm brief-more" onClick={() => open?.({ kind: 'today' })}>Full summary <LineIcon name="chevRight" size={16} /></button>
    </section>
  )
}
