import { useState } from 'react'
import { nice, relative, today } from '../lib/dates'
import { areaById } from '../lib/areas'
import { areaSummary } from '../lib/areaView'
import type { Task } from '../lib/types'
import { LineIcon, useApp } from '../ui'
import { TaskForm } from './Tasks'
import './area.css'

const Dot = ({ color }: { color: string }) => <span className="arp-dot" style={{ background: color }} aria-hidden />

export default function AreaPage({ areaId, onBack }: { areaId: string; onBack: () => void }) {
  const { state } = useApp()
  const [edit, setEdit] = useState<Task | null>(null)
  const ref = today()
  const area = areaById(state, areaId)
  const s = areaSummary(state, areaId, ref)
  const hours = Math.round((s.focusMinLast30 / 60) * 10) / 10
  return (
    <div className="page arp-page">
      <div className="arp-head">
        <button className="icon-btn" onClick={onBack} aria-label="Back"><LineIcon name="back" size={20} /></button>
        <Dot color={area?.color ?? 'var(--muted)'} />
        <h2 className="arp-name">{area?.name ?? 'Area'}</h2>
      </div>
      <p className="arp-muted">{s.lastDone ? `Last done: ${s.lastDone.title}, ${relative(s.lastDone.date, ref)}` : 'Nothing done here yet'}</p>
      <p className="arp-muted">{`This month: ${s.doneLast30} done, ${hours} h focus`}</p>

      <section className="arp-sec">
        <h3>Tasks</h3>
        {s.openTasks.length === 0 ? <p className="arp-muted">No open tasks.</p> : (
          <ul className="arp-list">
            {s.openTasks.slice(0, 8).map((t) => (
              <li key={t.id}><button className="arp-row" onClick={() => setEdit(t)}><span className="arp-title">{t.title}</span><span className="arp-sub">{t.dueDate ? nice(t.dueDate) : 'No date'}</span></button></li>
            ))}
          </ul>
        )}
        {s.openTasks.length > 8 && <p className="arp-muted">{`and ${s.openTasks.length - 8} more`}</p>}
      </section>
      <section className="arp-sec">
        <h3>Habits</h3>
        {s.habits.length === 0 ? <p className="arp-muted">No habits.</p> : (
          <ul className="arp-list">{s.habits.map((h) => <li key={h.id} className="arp-row"><Dot color={h.color} /><span className="arp-title">{h.name}</span></li>)}</ul>
        )}
      </section>
      <section className="arp-sec">
        <h3>Goals</h3>
        {s.goals.length === 0 ? <p className="arp-muted">No goals.</p> : (
          <ul className="arp-list">{s.goals.map((g) => <li key={g.id} className="arp-row"><Dot color={g.color} /><span className="arp-title">{g.name}</span>{g.targetDate && <span className="arp-sub">{nice(g.targetDate)}</span>}</li>)}</ul>
        )}
      </section>
      {edit && <TaskForm task={edit} onClose={() => setEdit(null)} />}
    </div>
  )
}
