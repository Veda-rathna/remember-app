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
  const untimedOpen = state.tasks.some((t) => t.status === 'active' && !t.dueTime && !t.recurrence && !t.amount && (!t.dueDate || t.dueDate <= ref))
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
        <span className="brief-kicker">{evening ? "What's left today" : 'Your day'}</span>
        <span className="brief-meta">{total ? `${done} of ${total} done` : ''}{b.focusMin ? ` · ${b.focusMin} min focus` : ''}</span>
        <button className="linklike small" onClick={() => open?.({ kind: 'today' })}>Full summary</button>
      </div>
      {nothing ? <p className="muted brief-empty">{evening ? 'All done for today. Rest well.' : 'Nothing planned yet. Pick something from your tasks, or let auto-plan fill your day.'}</p> : (
        <>
          {shown.length > 0 && <ul className="brief-time">
            {shown.map((t) => (
              <li key={t.id + t.time} className={t.done ? 'done' : (t.end ?? 0) <= nowMin ? 'past' : ''}>
                <span className="bt-time">{niceTime(t.time)}</span><span className="bt-title">{t.title}</span>
                {!t.done && <button className="icon-btn" aria-label={`Mark ${t.title} done`} onClick={() => finish(t.id)}><LineIcon name="check" size={18} /></button>}
              </li>
            ))}
            {timed.length > 4 && <li><button className="linklike small" onClick={() => setMore(!more)}>{more ? 'Show less' : `${timed.length - 4} more`}</button></li>}
          </ul>}
          <div className="brief-chips">
            {due.length > 0 && <button className="bchip" onClick={() => go('tasks')}><LineIcon name="tasks" size={16} />{due.length} due today</button>}
            {b.overdue.length > 0 && <button className="bchip bad" onClick={() => open?.({ kind: 'autoplan', taskIds: b.overdue.map((o) => o.id), days: 3 })}><LineIcon name="warn" size={16} />{b.overdue.length} overdue</button>}
            {b.habitsLeft.length > 0 && b.habitsLeft.slice(0, 3).map((h) => (
              <button key={h.id} className="bchip habit" onClick={() => update((d) => { const i = d.habits.findIndex((x) => x.id === h.id); if (i >= 0) d.habits[i] = checkIn(d.habits[i], ref) })} title="Tap to check in">
                <LineIcon name="flame" size={16} />{h.name}</button>
            ))}
            {b.habitsLeft.length > 3 && <button className="bchip" onClick={() => go('track')}>+{b.habitsLeft.length - 3} habits</button>}
          </div>
        </>
      )}
      {!evening && b.bills.length > 0 && (
        <button className="brief-bills linklike" onClick={() => go('money', 'bills')}>
          <LineIcon name="receipt" size={16} /> Bills this week: {b.bills.slice(0, 2).map((x) => `${x.label} ${money(x.amount, cur)} ${x.date === ref ? 'today' : nice(x.date)}${x.autopay ? ' (autopay)' : ''}`).join(', ')}{b.bills.length > 2 ? ` and ${b.bills.length - 2} more` : ''}
        </button>
      )}
      {untimedOpen && <div className="brief-actions">
        <button className="btn ghost sm" onClick={() => open?.({ kind: 'autoplan', days: 1 })}><LineIcon name="wand" size={16} /> Auto-plan my day</button>
      </div>}
    </section>
  )
}
