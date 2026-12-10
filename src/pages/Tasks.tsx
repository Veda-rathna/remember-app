import { useEffect, useState } from 'react'
import { nice, relative, today, unitLabel, type Unit } from '../lib/dates'
import { anchorDayOf, completeTask, taskStatus, uid, undoComplete } from '../lib/engine'
import type { Priority, Task } from '../lib/types'
import { CatDot, CategorySelect, Empty, Field, Modal, OffsetsInput, Pill, money, num, stagger, useApp } from '../ui'

export function TaskForm({ task, onClose, presetAssetId }: { task?: Task; onClose: () => void; presetAssetId?: string }) {
  const { state, update, toast } = useApp()
  const [t, setT] = useState<Task>(
    task ?? {
      id: uid(), title: '', priority: 'medium', status: 'active', dueDate: today(), reminders: state.settings.taskReminders,
      history: [], createdAt: today(), assetId: presetAssetId,
    },
  )
  const [repeat, setRepeat] = useState(!!t.recurrence)
  const set = (p: Partial<Task>) => setT((x) => ({ ...x, ...p }))
  const r = t.recurrence ?? { every: 1, unit: 'month' as Unit, anchor: 'schedule' as const }

  const save = () => {
    if (!t.title.trim()) return
    const out: Task = { ...t, title: t.title.trim(), recurrence: repeat ? { ...r, anchorDay: t.dueDate ? anchorDayOf(t.dueDate) : undefined } : undefined }
    update((d) => {
      const i = d.tasks.findIndex((x) => x.id === out.id)
      if (i >= 0) d.tasks[i] = out
      else d.tasks.unshift(out)
    })
    toast(task ? 'Task saved' : 'Task added')
    onClose()
  }

  return (
    <Modal title={task ? 'Edit task' : 'New task'} onClose={onClose}
      footer={<>
        {task && <button className="btn danger ghost" onClick={() => { if (confirm('Delete this task and its history?')) { update((d) => { d.tasks = d.tasks.filter((x) => x.id !== t.id) }); toast('Task deleted'); onClose() } }}>Delete</button>}
        <span className="spacer" />
        <button className="btn ghost" onClick={onClose}>Cancel</button>
        <button className="btn primary" onClick={save} disabled={!t.title.trim()}>Save</button>
      </>}>
      <Field label="What needs doing?"><input value={t.title} onChange={(e) => set({ title: e.target.value })} placeholder="e.g. Pay property tax" /></Field>
      <div className="grid2">
        <Field label="Due date"><input type="date" value={t.dueDate ?? ''} onChange={(e) => set({ dueDate: e.target.value || undefined })} /></Field>
        <Field label="Time (optional)"><input type="time" value={t.dueTime ?? ''} onChange={(e) => set({ dueTime: e.target.value || undefined })} /></Field>
        <Field label="Category"><CategorySelect value={t.categoryId} onChange={(v) => set({ categoryId: v })} /></Field>
        <Field label="Priority">
          <select value={t.priority} onChange={(e) => set({ priority: e.target.value as Priority })}>
            <option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option><option value="urgent">Urgent</option>
          </select>
        </Field>
      </div>
      <label className="check"><input type="checkbox" checked={repeat} onChange={(e) => setRepeat(e.target.checked)} /> Repeats</label>
      {repeat && (
        <div className="repeat-box">
          <span>Every</span>
          <input className="w-num" type="number" min={1} value={r.every} onChange={(e) => set({ recurrence: { ...r, every: Math.max(1, Number(e.target.value) || 1) } })} />
          <select value={r.unit} onChange={(e) => set({ recurrence: { ...r, unit: e.target.value as Unit } })}>
            <option value="day">days</option><option value="week">weeks</option><option value="month">months</option><option value="year">years</option>
          </select>
          <select value={r.anchor} onChange={(e) => set({ recurrence: { ...r, anchor: e.target.value as 'schedule' | 'completion' } })}>
            <option value="schedule">on a fixed schedule</option>
            <option value="completion">after I complete it</option>
          </select>
        </div>
      )}
      <Field label="Remind me (days before)" hint="0 = on the day. Several allowed, e.g. 30, 7, 1"><OffsetsInput value={t.reminders} onChange={(v) => set({ reminders: v })} /></Field>
      <Field label="Linked asset">
        <select value={t.assetId ?? ''} onChange={(e) => set({ assetId: e.target.value || undefined })}>
          <option value="">None</option>
          {state.assets.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
      </Field>
      <Field label="Notes"><textarea rows={3} value={t.notes ?? ''} onChange={(e) => set({ notes: e.target.value || undefined })} /></Field>
      {task && task.history.length > 0 && (
        <div>
          <h3 className="sub-title">History</h3>
          <ul className="history">
            {task.history.map((c) => (
              <li key={c.id}>{c.skipped ? 'Skipped' : 'Done'} {nice(c.doneDate, true)} (due {nice(c.dueDate, true)}){c.cost ? ` · ${money(c.cost, state.settings.currency)}` : ''}{c.missed ? ` · missed ${c.missed}` : ''}{c.notes ? ` · ${c.notes}` : ''}</li>
            ))}
          </ul>
        </div>
      )}
    </Modal>
  )
}

function CompleteModal({ task, onClose }: { task: Task; onClose: () => void }) {
  const { update, toast } = useApp()
  const [date, setDate] = useState(today())
  const [cost, setCost] = useState('')
  const [notes, setNotes] = useState('')
  return (
    <Modal title={`Complete: ${task.title}`} onClose={onClose}
      footer={<><span className="spacer" /><button className="btn ghost" onClick={onClose}>Cancel</button>
        <button className="btn primary" onClick={() => {
          update((d) => { const i = d.tasks.findIndex((x) => x.id === task.id); d.tasks[i] = completeTask(d.tasks[i], date, { cost: num(cost), notes: notes || undefined }) })
          toast('Marked done', () => update((d) => { const i = d.tasks.findIndex((x) => x.id === task.id); d.tasks[i] = undoComplete(d.tasks[i]) }))
          onClose()
        }}>Mark done</button></>}>
      <div className="grid2">
        <Field label="Done on"><input type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label="Cost (optional)"><input inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} placeholder="0" /></Field>
      </div>
      <Field label="Notes"><input value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
    </Modal>
  )
}

export default function Tasks() {
  const { state, update, toast, focus } = useApp()
  const [tab, setTab] = useState<'active' | 'done' | 'archived'>('active')
  const [cat, setCat] = useState<string | undefined>()
  const [q, setQ] = useState('')
  const [edit, setEdit] = useState<Task | null>(null)
  const [complete, setComplete] = useState<Task | null>(null)
  const ref = today()

  useEffect(() => {
    const t = focus && state.tasks.find((x) => x.id === focus)
    if (t) setEdit(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus])

  const list = state.tasks
    .filter((t) => t.status === tab)
    .filter((t) => !cat || t.categoryId === cat)
    .filter((t) => !q || t.title.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999'))

  return (
    <div className="page">
      <div className="toolbar">
        <div className="tabs" role="tablist">
          {(['active', 'done', 'archived'] as const).map((x) => (
            <button key={x} role="tab" aria-selected={tab === x} className={tab === x ? 'tab on' : 'tab'} onClick={() => setTab(x)}>{x[0].toUpperCase() + x.slice(1)}</button>
          ))}
        </div>
        <input className="search" placeholder="Search tasks" value={q} onChange={(e) => setQ(e.target.value)} />
        <CategorySelect value={cat} onChange={setCat} />
      </div>
      {list.length === 0 ? <Empty title={tab === 'active' ? 'No tasks yet' : `No ${tab} tasks`}><p>Use + Add to create one.</p></Empty> : (
        <ul className="list">
          {list.map((t, k) => {
            const st = taskStatus(t, ref)
            return (
              <li key={t.id} className={`row row-${st} enter`} style={stagger(k)}>
                <span className="row-icon" aria-hidden>{t.recurrence ? '↻' : '✓'}</span>
                <button className="row-main linklike" onClick={() => setEdit(t)}>
                  <span className="row-title">{t.title}{t.priority === 'urgent' || t.priority === 'high' ? <span className="prio"> !</span> : null}</span>
                  <span className="row-sub">
                    <CatDot id={t.categoryId} />
                    {t.dueDate ? ` Due ${nice(t.dueDate)} (${relative(t.dueDate, ref)})` : ' No date'}
                    {t.recurrence ? ` · every ${unitLabel(t.recurrence.every, t.recurrence.unit)}` : ''}
                    {t.history.length ? ` · done ${t.history.length}×` : ''}
                  </span>
                </button>
                <Pill status={st} />
                <span className="row-actions">
                  {t.status === 'active' && <button className="btn primary sm" onClick={() => setComplete(t)}>Done</button>}
                  {t.status === 'active' && t.recurrence && <button className="btn ghost sm" onClick={() => { update((d) => { const i = d.tasks.findIndex((x) => x.id === t.id); d.tasks[i] = completeTask(d.tasks[i], ref, { skipped: true }) }); toast('Skipped to next occurrence') }}>Skip</button>}
                  {t.status !== 'archived' ? (
                    <button className="btn ghost sm" onClick={() => { update((d) => { d.tasks.find((x) => x.id === t.id)!.status = 'archived' }); toast('Archived', () => update((d) => { d.tasks.find((x) => x.id === t.id)!.status = t.status })) }}>Archive</button>
                  ) : (
                    <button className="btn ghost sm" onClick={() => update((d) => { d.tasks.find((x) => x.id === t.id)!.status = 'active' })}>Restore</button>
                  )}
                  {t.status === 'done' && <button className="btn ghost sm" onClick={() => update((d) => { d.tasks.find((x) => x.id === t.id)!.status = 'active' })}>Reopen</button>}
                </span>
              </li>
            )
          })}
        </ul>
      )}
      {edit && <TaskForm task={edit} onClose={() => setEdit(null)} />}
      {complete && <CompleteModal task={complete} onClose={() => setComplete(null)} />}
    </div>
  )
}
