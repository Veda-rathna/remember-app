// Goals: bring together the money saved, the steps to take and the habits that help.
import { useEffect, useMemo, useRef, useState } from 'react'
import { nice, today } from '../lib/dates'
import { completeTask, uid } from '../lib/engine'
import { goalProgress } from '../lib/goals'
import type { Goal, Habit, SavingsGoal, Task } from '../lib/types'
import { Empty, Field, LineIcon, Modal, Progress, Ring, money, stagger, useApp, usePageAdd, ask } from '../ui'
import { AmountInput, ColorInput, DateInput, Select } from '../inputs'
import { AreaSelect } from '../AreaBits'
import './Goals.css'

const COLORS = ['#6fd6ff', '#6be3b0', '#ffc15e', '#ff8fa3', '#b69cff', '#8fbcff', '#f2a0c0']

function Bars({ goal }: { goal: Goal }) {
  const { state } = useApp()
  const cur = state.settings.currency
  const p = useMemo(() => goalProgress(state, goal, today()), [state, goal])
  return (
    <div className="goal-bars">
      {p.money && (
        <div className="goal-bar"><span className="goal-bar-label">Money</span><Progress pct={p.money.pct} tone="ok" />
          <span className="cap goal-line">{money(p.money.saved, cur)} of {money(p.money.target, cur)}</span>{p.money.perMonth ? <span className="cap goal-line muted">{money(Math.ceil(p.money.perMonth), cur)} a month to go</span> : null}</div>
      )}
      {p.steps && (
        <div className="goal-bar"><span className="goal-bar-label">Steps</span><Progress pct={p.steps.pct} /><span className="cap goal-line">{p.steps.done} of {p.steps.total} done</span></div>
      )}
      {p.habits && (
        <div className="goal-bar"><span className="goal-bar-label">Habits</span><Progress pct={p.habits.pct} tone="warn" /><span className="cap goal-line">{Math.round(p.habits.pct * 100)}% kept, last 30 days</span></div>
      )}
      {!p.money && !p.steps && !p.habits && <span className="cap muted">Nothing linked yet. Open it to link a savings goal, tasks or habits.</span>}
    </div>
  )
}

function dueText(g: Goal, daysLeft?: number) {
  if (!g.targetDate) return 'No target date'
  const l = daysLeft ?? 0
  return `By ${nice(g.targetDate, true)} · ${l < 0 ? `${-l} day${l === -1 ? '' : 's'} late` : l === 0 ? 'today' : `${l} day${l === 1 ? '' : 's'} left`}`
}

function GoalCard({ goal, k, on, onOpen }: { goal: Goal; k: number; on: boolean; onOpen: () => void }) {
  const { state, update } = useApp()
  const ref = today()
  const p = useMemo(() => goalProgress(state, goal, ref), [state, goal, ref])
  const el = useRef<HTMLDivElement>(null)
  useEffect(() => { if (on) el.current?.scrollIntoView({ block: 'center' }) }, [on])
  const finish = (t: Task) => update((d) => { const i = d.tasks.findIndex((x) => x.id === t.id); if (i >= 0) d.tasks[i] = completeTask(d.tasks[i], ref) })
  return (
    <div ref={el} className={`card goal-card enter ${on ? 'on' : ''} ${goal.done ? 'done' : ''}`} style={{ ...stagger(k), ['--goal-c' as string]: goal.color }}>
      <button className="goal-card-head linklike" onClick={onOpen} aria-label={`Open ${goal.name}`}>
        <Ring pct={p.overall} size={64} stroke={6}><b>{Math.round(p.overall * 100)}%</b></Ring>
        <span className="goal-card-text"><b>{goal.name}</b><span className="cap muted">{dueText(goal, p.daysLeft)}</span></span>
      </button>
      <Bars goal={goal} />
      {!goal.done && p.steps && p.steps.next.length > 0 && (
        <ul className="goal-next" aria-label="Next steps">
          {p.steps.next.map((t) => (
            <li key={t.id}>
              <button className="goal-tick" aria-label={`Mark ${t.title} done`} onClick={() => finish(t)} />
              <span><b>{t.title}</b>{t.dueDate && <span className="cap muted"> {nice(t.dueDate)}</span>}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function Picker<T extends { id: string }>({ title, items, label, chosen, onSave, onClose }: { title: string; items: T[]; label: (x: T) => string; chosen: string[]; onSave: (ids: string[]) => void; onClose: () => void }) {
  const [sel, setSel] = useState(new Set(chosen))
  const flip = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  return (
    <Modal title={title} onClose={onClose} footer={<><span className="spacer" /><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" onClick={() => { onSave([...sel]); onClose() }}>Save</button></>}>
      {items.length === 0 ? <p className="muted">Nothing to pick.</p> : (
        <ul className="goal-pick">{items.map((x) => (
          <li key={x.id}><label className="check"><input type="checkbox" checked={sel.has(x.id)} onChange={() => flip(x.id)} /> {label(x)}</label></li>
        ))}</ul>
      )}
    </Modal>
  )
}

export function GoalForm({ goal, onClose }: { goal?: Goal; onClose: () => void }) {
  const { state, update, toast } = useApp()
  const cur = state.settings.currency
  const [g, setG] = useState<Goal>(goal ?? { id: uid(), name: '', color: COLORS[(state.goals?.length ?? 0) % COLORS.length], createdAt: today() })
  const [saving, setSaving] = useState<string>(goal?.savingsGoalId ?? '')
  const [newTarget, setNewTarget] = useState<number | undefined>()
  const [pick, setPick] = useState<'tasks' | 'habits' | null>(null)
  const set = (p: Partial<Goal>) => setG((x) => ({ ...x, ...p }))
  const live = goal ? (state.goals ?? []).find((x) => x.id === goal.id) ?? goal : undefined
  const tasks = state.tasks.filter((t) => t.goalId === g.id && t.status !== 'archived')
  const habits = (state.habits ?? []).filter((h) => h.goalId === g.id && !h.archived)
  const freeSavings = (state.savingsGoals ?? []).filter((s) => s.id === goal?.savingsGoalId || !(state.goals ?? []).some((x) => x.savingsGoalId === s.id && x.id !== g.id))

  const save = () => {
    if (!g.name.trim()) return
    const out: Goal = { ...g, name: g.name.trim(), note: g.note?.trim() || undefined, savingsGoalId: saving && saving !== '__new' ? saving : undefined }
    update((d) => {
      if (saving === '__new' && newTarget) {
        const s: SavingsGoal = { id: uid(), name: out.name, target: newTarget, color: out.color, deposits: [], createdAt: today(), ...(out.targetDate ? { targetDate: out.targetDate } : {}) }
        d.savingsGoals.push(s)
        out.savingsGoalId = s.id
      }
      const i = d.goals.findIndex((x) => x.id === out.id)
      if (i >= 0) d.goals[i] = out; else d.goals.push(out)
    })
    toast(goal ? 'Goal saved' : 'Goal added')
    onClose()
  }
  const link = <K extends 'tasks' | 'habits'>(kind: K, ids: string[]) => update((d) => {
    const list: { id: string; goalId?: string }[] = kind === 'tasks' ? d.tasks : d.habits
    for (const x of list) {
      if (ids.includes(x.id)) x.goalId = g.id
      else if (x.goalId === g.id) x.goalId = undefined
    }
  })
  const unlink = (kind: 'tasks' | 'habits', id: string) => update((d) => { const x = (kind === 'tasks' ? d.tasks : d.habits).find((y) => y.id === id); if (x) x.goalId = undefined })
  const markDone = async () => {
    const archive = habits.length > 0 && await ask({ title: 'Archive its habits too?', body: `${habits.length} linked habit${habits.length === 1 ? '' : 's'} will move to Archived. Their streaks are kept.`, ok: 'Archive habits', cancel: 'Keep habits' })
    update((d) => {
      const x = d.goals.find((y) => y.id === g.id)
      if (x) { x.done = true; x.doneAt = today() }
      if (archive) for (const h of d.habits) if (h.goalId === g.id) h.archived = true
    })
    toast('Goal done. Well done.')
    onClose()
  }
  const remove = async () => {
    if (!(await ask({ title: 'Delete this goal?', body: 'Its tasks, habits and savings goal are kept, just no longer linked.', ok: 'Delete', danger: true }))) return
    update((d) => {
      d.goals = d.goals.filter((x) => x.id !== g.id)
      for (const t of d.tasks) if (t.goalId === g.id) t.goalId = undefined
      for (const h of d.habits) if (h.goalId === g.id) h.goalId = undefined
    })
    onClose()
  }
  const taskItems = state.tasks.filter((t) => t.status === 'active' || t.goalId === g.id).filter((t) => t.status !== 'archived')
  const habitItems = (state.habits ?? []).filter((h) => !h.archived)
  return (
    <Modal title={goal ? 'Edit goal' : 'New goal'} onClose={onClose}
      footer={<>
        {goal && <button className="btn danger ghost" onClick={remove}>Delete</button>}
        {goal && !live?.done && <button className="btn ghost" onClick={markDone}>Mark done</button>}
        {goal && live?.done && <button className="btn ghost" onClick={() => { update((d) => { const x = d.goals.find((y) => y.id === g.id); if (x) { x.done = false; delete x.doneAt } }); onClose() }}>Reopen</button>}
        <span className="spacer" /><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!g.name.trim()} onClick={save}>Save</button>
      </>}>
      <Field label="Goal"><input value={g.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Japan 2027" autoFocus={!goal} /></Field>
      <div className="grid2">
        <Field label="Target date (optional)"><DateInput optional value={g.targetDate} onChange={(v) => set({ targetDate: v })} /></Field>
        <Field label="Colour"><ColorInput value={g.color} onChange={(v) => set({ color: v })} label="Goal colour" /></Field>
      </div>
      <Field label="Area"><AreaSelect value={g.areaId} onChange={(v) => set({ areaId: v })} /></Field>
      <Field label="Savings goal">
        <Select value={saving} onChange={(e) => setSaving(e.target.value)}>
          <option value="">None</option>
          {freeSavings.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          <option value="__new">Create a new savings goal</option>
        </Select>
      </Field>
      {saving === '__new' && <Field label="Amount to save" hint="A savings goal with this name, colour and date is created"><AmountInput currency={cur} value={newTarget} onChange={setNewTarget} /></Field>}
      <Field label="Note"><textarea rows={2} value={g.note ?? ''} onChange={(e) => set({ note: e.target.value || undefined })} /></Field>
      {goal && (
        <>
          <h3 className="sub-title">Linked tasks</h3>
          {tasks.length === 0 ? <p className="muted small">No tasks linked.</p> : (
            <ul className="goal-links">{tasks.map((t) => <li key={t.id}><span>{t.title}</span><button className="btn ghost sm" aria-label={`Remove ${t.title}`} onClick={() => unlink('tasks', t.id)}><LineIcon name="close" size={16} /></button></li>)}</ul>
          )}
          <button className="btn ghost sm" onClick={() => setPick('tasks')}>Link tasks</button>
          <h3 className="sub-title">Linked habits</h3>
          {habits.length === 0 ? <p className="muted small">No habits linked.</p> : (
            <ul className="goal-links">{habits.map((h) => <li key={h.id}><span>{h.name}</span><button className="btn ghost sm" aria-label={`Remove ${h.name}`} onClick={() => unlink('habits', h.id)}><LineIcon name="close" size={16} /></button></li>)}</ul>
          )}
          <button className="btn ghost sm" onClick={() => setPick('habits')}>Link habits</button>
        </>
      )}
      {pick === 'tasks' && <Picker<Task> title="Link tasks" items={taskItems} label={(t) => t.title} chosen={tasks.map((t) => t.id)} onSave={(ids) => link('tasks', ids)} onClose={() => setPick(null)} />}
      {pick === 'habits' && <Picker<Habit> title="Link habits" items={habitItems} label={(h) => h.name} chosen={habits.map((h) => h.id)} onSave={(ids) => link('habits', ids)} onClose={() => setPick(null)} />}
    </Modal>
  )
}

export default function Goals() {
  const { state, focus } = useApp()
  const goals = state.goals ?? []
  const [edit, setEdit] = useState<Goal | null | undefined>()
  const [showDone, setShowDone] = useState(() => !!goals.find((g) => g.id === focus)?.done)
  const active = goals.filter((g) => !g.done)
  const done = goals.filter((g) => g.done)
  usePageAdd('New goal', () => setEdit(null))
  return (
    <>
      {goals.length === 0 ? (
        <Empty place="track-goals" action={{ onClick: () => setEdit(null) }} />
      ) : (
        <>
          <div className="goal-list">
            {active.map((g, k) => <GoalCard key={g.id} goal={g} k={k} on={g.id === focus} onOpen={() => setEdit(g)} />)}
          </div>
          {done.length > 0 && (
            <>
              <button className="btn ghost sm goal-done-toggle" aria-expanded={showDone} onClick={() => setShowDone(!showDone)}>Done <span className="count">{done.length}</span></button>
              {showDone && <div className="goal-list">{done.map((g, k) => <GoalCard key={g.id} goal={g} k={k} on={g.id === focus} onOpen={() => setEdit(g)} />)}</div>}
            </>
          )}
        </>
      )}
      {edit !== undefined && <GoalForm goal={edit ?? undefined} onClose={() => setEdit(undefined)} />}
    </>
  )
}
