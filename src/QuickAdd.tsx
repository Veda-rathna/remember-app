// Plain-words entry: type one sentence, check the preview card, tap Save.
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { nice, today } from './lib/dates'
import { niceTime } from './lib/schedule'
import { uid } from './lib/engine'
import { KIND_LABEL, describeRepeat, parseEntry, receivedName, type Kind, type Parsed } from './lib/quick'
import type { Habit, IncomeSource, ManualExpense, ReceivedKind, ReceivedMoney, Task } from './lib/types'
import { AmountInput, DateInput, Select, TimeInput } from './inputs'
import { MicButton } from './MicButton'
import { CategorySelect, Field, LineIcon, Modal, type LineName, touchOnly, useApp } from './ui'

const named = <K extends string>(load: () => Promise<Record<K, unknown>>, name: K) =>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  lazy(() => load().then((m) => ({ default: m[name] as React.ComponentType<any> })))
const TaskForm = named(() => import('./pages/Tasks'), 'TaskForm')
const ExpenseForm = named(() => import('./pages/Money'), 'ExpenseForm')
const IncomeForm = named(() => import('./pages/Money'), 'IncomeForm')
const ReceivedForm = named(() => import('./pages/Money'), 'ReceivedForm')
const RECEIVED_TYPES: [ReceivedKind, string][] = [['family', 'From family'], ['gift', 'Gift'], ['refund', 'Refund'], ['cashback', 'Cashback'], ['reimbursed', 'Reimbursed'], ['other', 'Other']]
const HabitForm = named(() => import('./pages/Track'), 'HabitForm')

const KIND_ICON: Record<Kind, LineName> = { bill: 'repeat', habit: 'flame', expense: 'receipt', income: 'income', received: 'gift', task: 'tasks' }
const HABIT_COLORS = ['#6fd6ff', '#6be3b0', '#ffc15e', '#ff8fa3', '#b69cff', '#8fbcff', '#f2a0c0']
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const needsAmount = (p: Parsed) => p.kind === 'bill' || p.kind === 'expense' || p.kind === 'income' || p.kind === 'received'
const valid = (p: Parsed) => {
  if (needsAmount(p) && !((p as { amount: number }).amount > 0)) return false
  return p.kind === 'expense' || p.kind === 'received' || !!(p.kind === 'habit' || p.kind === 'income' ? p.name : p.title).trim()
}
const titleOf = (p: Parsed) => (p.kind === 'habit' ? p.name : p.kind === 'income' ? p.name : p.kind === 'received' ? receivedName(p) : p.kind === 'expense' ? p.note || 'Expense' : p.title)

/** The sentence box with its preview card. `onDone` is called after saving or when the full form closes. */
export default function QuickAdd({ initialText = '', autoFocus, voice, compact, onDone }: {
  initialText?: string; autoFocus?: boolean; voice?: boolean; compact?: boolean; onDone?: () => void
}) {
  const { state, update, toast } = useApp()
  const [text, setText] = useState(initialText)
  const [as, setAs] = useState<Kind | undefined>()
  const [p, setP] = useState<Parsed | null>(null)
  const [full, setFull] = useState<Parsed | null>(null)
  const box = useRef<HTMLInputElement>(null)
  const stateRef = useRef(state)
  stateRef.current = state

  // read the sentence 150 ms after the last key
  useEffect(() => {
    if (!text.trim()) { setP(null); return }
    const t = setTimeout(() => setP(parseEntry(text, today(), stateRef.current, as)), 150)
    return () => clearTimeout(t)
  }, [text, as])
  useEffect(() => { if (autoFocus && !touchOnly()) box.current?.focus() }, [autoFocus])

  const set = (patch: Partial<Parsed>) => setP((x) => (x ? ({ ...x, ...patch } as Parsed) : x))
  const cur = state.settings.currency

  const save = () => {
    if (!p || !valid(p)) return
    const id = uid()
    const day = today()
    let title = titleOf(p)
    if (p.kind === 'task' || p.kind === 'bill') {
      const t: Task = {
        id, title: p.title.trim(), priority: p.kind === 'task' ? p.priority : 'medium', status: 'active', dueDate: p.dueDate,
        dueTime: p.kind === 'task' ? p.dueTime : undefined, recurrence: p.recurrence, categoryId: p.categoryId, reminders: state.settings.taskReminders,
        history: [], createdAt: day, goalId: p.goalId, areaId: p.kind === 'task' ? p.areaId : undefined,
        inbox: p.kind === 'task' && !p.dueDate && !p.recurrence ? true : undefined, // T2: no date at all goes to the inbox
        amount: p.amount,
        steps: p.kind === 'task' && p.steps ? p.steps.map((x) => ({ id: uid(), title: x, done: false })) : undefined,
        notes: p.kind === 'bill' && p.times ? `${p.times} payments in all` : undefined,
      }
      for (const k of Object.keys(t) as (keyof Task)[]) if (t[k] === undefined) delete t[k]
      update((d) => { d.tasks.unshift(t) })
      title = t.title
      toast(`Added: ${title}`, () => update((d) => { d.tasks = d.tasks.filter((x) => x.id !== id) }))
    } else if (p.kind === 'expense') {
      const e: ManualExpense = { id, date: p.date, amount: p.amount, categoryId: p.categoryId ?? 'other', ...(p.note.trim() ? { note: p.note.trim() } : {}) }
      update((d) => { d.manualExpenses.unshift(e) })
      toast(`Added: ${title}`, () => update((d) => { d.manualExpenses = d.manualExpenses.filter((x) => x.id !== id) }))
    } else if (p.kind === 'income') {
      const i: IncomeSource = { id, name: p.name.trim(), type: /salary/i.test(p.name) ? 'salary' : 'other', amount: p.amount, active: false, receipts: [{ id: uid(), date: p.date, amount: p.amount }], createdAt: day }
      update((d) => { d.incomes.unshift(i) })
      toast(`Added: ${title}`, () => update((d) => { d.incomes = d.incomes.filter((x) => x.id !== id) }))
    } else if (p.kind === 'received') {
      const r: ReceivedMoney = { id, date: p.date, amount: p.amount, kind: p.type, createdAt: day, ...(p.from?.trim() ? { from: p.from.trim() } : {}), ...(p.note.trim() ? { note: p.note.trim() } : {}) }
      update((d) => { d.received ??= []; d.received.unshift(r) })
      toast(`Added: ${title}`, () => update((d) => { d.received = (d.received ?? []).filter((x) => x.id !== id) }))
    } else {
      const h: Habit = {
        id, name: p.name.trim(), color: HABIT_COLORS[(state.habits?.length ?? 0) % HABIT_COLORS.length], target: 1, log: {}, createdAt: day,
        days: p.days, time: p.time, durationMin: p.time ? p.durationMin : undefined, goalId: p.goalId, areaId: p.areaId,
      }
      for (const k of Object.keys(h) as (keyof Habit)[]) if (h[k] === undefined) delete h[k]
      update((d) => { d.habits.push(h) })
      toast(`Added: ${title}`, () => update((d) => { d.habits = d.habits.filter((x) => x.id !== id) }))
    }
    setText(''); setP(null); setAs(undefined)
    onDone?.()
  }

  const close = () => { setFull(null); setText(''); setP(null); onDone?.() }
  const alts = p && p.confidence === 'low' && p.alternatives ? [p.kind, ...p.alternatives] : null
  const names = alts?.map((k, i) => (i ? KIND_LABEL[k].toLowerCase() : KIND_LABEL[k])) ?? []
  const question = names.length ? `${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}?` : ''

  return (
    <div className={compact ? 'qa qa-compact' : 'qa'}>
      <div className="quick-row">
        <input ref={box} className="quick-input" value={text} aria-label="Type it" placeholder="e.g. Pay rent 15k on 5th every month" enterKeyHint="done"
          onChange={(e) => { setText(e.target.value); setAs(undefined) }}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (p && valid(p)) save() } }} />
        <MicButton autoStart={voice} onText={(t) => { setText(t); setAs(undefined) }} onFallback={() => box.current?.focus()} />
      </div>
      {p && (
        <div className="quick-card" aria-live="polite">
          <div className="quick-head"><span className="quick-kind"><LineIcon name={KIND_ICON[p.kind]} size={16} /> {KIND_LABEL[p.kind]}</span>
            <span className="muted small">{summaryLine(p, cur)}</span></div>
          {alts && (
            <div className="quick-alts" role="group" aria-label={question}>
              <span className="muted small">{question}</span>
              {alts.map((k) => <button key={k} type="button" className={k === p.kind ? 'chip on' : 'chip'} aria-pressed={k === p.kind} onClick={() => setAs(k)}>{KIND_LABEL[k]}</button>)}
            </div>
          )}
          <div className="quick-fields">
            {p.kind === 'task' && <>
              <Field label="What"><input value={p.title} onChange={(e) => set({ title: e.target.value })} /></Field>
              <Field label="Date"><DateInput optional value={p.dueDate} onChange={(v) => set({ dueDate: v })} /></Field>
              <Field label="Time"><TimeInput optional value={p.dueTime} onChange={(v) => set({ dueTime: v })} /></Field>
              <Field label="Category"><CategorySelect value={p.categoryId} onChange={(v) => set({ categoryId: v })} /></Field>
            </>}
            {p.kind === 'bill' && <>
              <Field label="Name"><input value={p.title} onChange={(e) => set({ title: e.target.value })} /></Field>
              <Field label="Amount"><AmountInput currency={cur} value={p.amount || undefined} onChange={(v) => set({ amount: v ?? 0 })} /></Field>
              <Field label="Due"><DateInput value={p.dueDate} onChange={(v) => v && set({ dueDate: v })} /></Field>
              <Field label="Category"><CategorySelect value={p.categoryId} onChange={(v) => set({ categoryId: v })} /></Field>
            </>}
            {p.kind === 'habit' && <>
              <Field label="Habit"><input value={p.name} onChange={(e) => set({ name: e.target.value })} /></Field>
              <Field label="Time"><TimeInput optional value={p.time} onChange={(v) => set({ time: v, durationMin: v ? p.durationMin ?? 30 : undefined })} /></Field>
            </>}
            {p.kind === 'expense' && <>
              <Field label="Amount"><AmountInput currency={cur} value={p.amount || undefined} onChange={(v) => set({ amount: v ?? 0 })} /></Field>
              <Field label="Date"><DateInput past value={p.date} onChange={(v) => v && set({ date: v })} /></Field>
              <Field label="Category"><CategorySelect value={p.categoryId} emptyLabel="Other" onChange={(v) => set({ categoryId: v })} /></Field>
              <Field label="Note"><input value={p.note} onChange={(e) => set({ note: e.target.value })} /></Field>
            </>}
            {p.kind === 'income' && <>
              <Field label="Name"><input value={p.name} onChange={(e) => set({ name: e.target.value })} /></Field>
              <Field label="Amount"><AmountInput currency={cur} value={p.amount || undefined} onChange={(v) => set({ amount: v ?? 0 })} /></Field>
              <Field label="Date"><DateInput past value={p.date} onChange={(v) => v && set({ date: v })} /></Field>
            </>}
            {p.kind === 'received' && <>
              <Field label="From"><input value={p.from ?? ''} placeholder="e.g. Dad" onChange={(e) => set({ from: e.target.value })} /></Field>
              <Field label="Amount"><AmountInput currency={cur} value={p.amount || undefined} onChange={(v) => set({ amount: v ?? 0 })} /></Field>
              <Field label="Kind"><Select value={p.type} onChange={(e) => set({ type: e.target.value as ReceivedKind })}>{RECEIVED_TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
              <Field label="Date"><DateInput past value={p.date} onChange={(v) => v && set({ date: v })} /></Field>
            </>}
          </div>
          {p.kind === 'received' && <p className="muted small quick-repeat">Kept apart from income</p>}
          {(p.kind === 'bill' || p.kind === 'task' || p.kind === 'habit') && (
            <p className="muted small quick-repeat">
              Repeat: {p.kind === 'habit' ? describeRepeat(undefined, p.days ?? [0, 1, 2, 3, 4, 5, 6]) : describeRepeat(p.recurrence)}
              {p.kind === 'bill' && p.times ? `, ${p.times} payments` : ''}
            </p>
          )}
          <div className="quick-actions">
            <button type="button" className="btn ghost" onClick={() => setFull(p)}>Open full form</button>
            <span className="spacer" />
            <button type="button" className="btn primary" disabled={!valid(p)} onClick={save}>Save</button>
          </div>
        </div>
      )}
      {full && (
        <Suspense fallback={null}>
          {(full.kind === 'task' || full.kind === 'bill') && <TaskForm onClose={close} preset={{
            title: full.title, dueDate: full.dueDate, dueTime: full.kind === 'task' ? full.dueTime : undefined,
            recurrence: full.recurrence, categoryId: full.categoryId, priority: full.kind === 'task' ? full.priority : 'medium', goalId: full.goalId, amount: full.amount, areaId: full.kind === 'task' ? full.areaId : undefined,
            steps: full.kind === 'task' && full.steps ? full.steps.map((x) => ({ id: uid(), title: x, done: false })) : undefined,
            notes: full.kind === 'bill' && full.times ? `${full.times} payments in all` : undefined,
          } satisfies Partial<Task>} />}
          {full.kind === 'expense' && <ExpenseForm onClose={close} initial={{ amount: full.amount, date: full.date, categoryId: full.categoryId ?? 'other', note: full.note || undefined } satisfies Partial<ManualExpense>} />}
          {full.kind === 'income' && <IncomeForm onClose={close} initial={{ name: full.name, amount: full.amount, type: /salary/i.test(full.name) ? 'salary' : 'other' } satisfies Partial<IncomeSource>} />}
          {full.kind === 'received' && <ReceivedForm onClose={close} initial={{ amount: full.amount, date: full.date, kind: full.type, from: full.from, note: full.note || undefined } satisfies Partial<ReceivedMoney>} />}
          {full.kind === 'habit' && <HabitForm onClose={close} initial={{ name: full.name, time: full.time, days: full.days, durationMin: full.durationMin, goalId: full.goalId, areaId: full.areaId } satisfies Partial<Habit>} />}
        </Suspense>
      )}
    </div>
  )
}

function summaryLine(p: Parsed, cur: string) {
  const d = (x?: string) => (x ? (x === today() ? 'today' : nice(x)) : '')
  const t = (x?: string) => (x ? niceTime(x) : '')
  const when = p.kind === 'task' ? [d(p.dueDate), t(p.dueTime)].filter(Boolean).join(' ') : p.kind === 'bill' ? d(p.dueDate) : p.kind === 'habit' ? t(p.time) : d(p.date)
  const amt = 'amount' in p && p.amount ? new Intl.NumberFormat('en-IN', { style: 'currency', currency: cur, maximumFractionDigits: 2 }).format(p.amount) : ''
  const days = p.kind === 'habit' && p.days ? p.days.map((d) => DAY_NAMES[d]).join(' ') : ''
  return [amt, when, days].filter(Boolean).join(' · ')
}

/** The same box in a dialog (used by search and the shell). */
export function QuickModal({ text, onClose }: { text: string; onClose: () => void }) {
  return (
    <Modal title="Add it" onClose={onClose}>
      <QuickAdd initialText={text} autoFocus onDone={onClose} />
    </Modal>
  )
}
