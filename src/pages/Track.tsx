// Track: habits with streaks and a heatmap, the focus (Pomodoro) timer, and the weekly review.
import { lazy, Suspense, useMemo, useRef, useState } from 'react'
import { rangeLabel } from './rangeLabel'
import { addDays, nice, today } from '../lib/dates'
import { completeTask, uid } from '../lib/engine'
import { checkIn, countOn, doneOn, heatmap, plannedOn, streak } from '../lib/habits'
import { focusToday, fmtClock, fmtDuration, lengthMs, minutesByTask, ROUNDS } from '../lib/focus'
import { weekReview } from '../lib/review'
import { labelTime, weekStart } from '../lib/calendar'
import { HABIT_DURATION, toMin } from '../lib/schedule'
import type { Habit } from '../lib/types'
import { moveTask } from '../lib/taskflow'
import { offerAfterPush } from '../PushOffer'
import { useFocus } from '../focusTimer'
import { AnimatedNumber, Empty, Field, LineIcon, Modal, Ring, money, stagger, useApp, useMedia, usePageAdd, ask } from '../ui'
import { MoreMenu, Popover } from '../popover'
import { SubNav } from '../subnav'
import { DateButton, DateInput, DurationInput, NumberInput, TimeInput, Select } from '../inputs'
import { GoalChip, GoalField } from '../goalBits'
import { AreaDot, AreaSelect } from '../AreaBits'
import { StuckSection } from './StuckSection'
import './Track.css'
import './wp3.css'

const Goals = lazy(() => import('./Goals'))
const Balance = lazy(() => import('./Balance'))
const Insights = lazy(() => import('./Insights'))

const COLORS = ['#6fd6ff', '#6be3b0', '#ffc15e', '#ff8fa3', '#b69cff', '#8fbcff', '#f2a0c0']
const DAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/* ---------- Habits ---------- */

export function HabitForm({ habit, onClose, initial }: { habit?: Habit; onClose: () => void; initial?: Partial<Habit> }) {
  const { state, update, toast } = useApp()
  const [h, setH] = useState<Habit>(habit ?? { id: uid(), name: '', color: COLORS[(state.habits?.length ?? 0) % COLORS.length], target: 1, log: {}, createdAt: today(), ...initial })
  const set = (p: Partial<Habit>) => setH((x) => ({ ...x, ...p }))
  const days = h.days?.length ? h.days : [0, 1, 2, 3, 4, 5, 6]
  const save = () => {
    if (!h.name.trim()) return
    const out = { ...h, name: h.name.trim(), days: days.length === 7 ? undefined : days, durationMin: h.time ? h.durationMin : undefined }
    update((d) => { const i = d.habits.findIndex((x) => x.id === h.id); if (i >= 0) d.habits[i] = out; else d.habits.push(out) })
    toast(`${habit ? 'Habit saved' : 'Habit added'}${out.time ? ', shown on the calendar' : ''}`)
    onClose()
  }
  return (
    <Modal title={habit ? 'Edit habit' : 'New habit'} onClose={onClose}
      footer={<>
        {habit && <button className="btn danger ghost" onClick={async () => { if (await ask({ title: 'Delete this habit?', body: 'Its check-ins and streaks are deleted too.', ok: 'Delete', danger: true })) { update((d) => { d.habits = d.habits.filter((x) => x.id !== h.id) }); onClose() } }}>Delete</button>}
        {habit && <button className="btn ghost" onClick={() => { update((d) => { const x = d.habits.find((y) => y.id === h.id); if (x) x.archived = !x.archived }); onClose() }}>{habit.archived ? 'Restore' : 'Archive'}</button>}
        <span className="spacer" /><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!h.name.trim()} onClick={save}>Save</button>
      </>}>
      <Field label="Habit"><input value={h.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Gym, Reading 20 pages, Water" /></Field>
      <Field label="Which days">
        <div className="day-pick">{DAYS.map((l, i) => (
          <button key={i} type="button" aria-label={DAY_NAMES[i]} aria-pressed={days.includes(i)} className={days.includes(i) ? 'day-btn on' : 'day-btn'}
            onClick={() => { const n = days.includes(i) ? days.filter((x) => x !== i) : [...days, i].sort(); if (n.length) set({ days: n }) }}>{l}</button>
        ))}</div>
      </Field>
      <div className="grid2">
        <Field label="Time (optional)" hint="Shows it on the calendar"><TimeInput optional value={h.time} onChange={(v) => set({ time: v })} /></Field>
        <Field label="Length" hint={h.time ? 'How long it blocks on the calendar' : 'Add a time first'}>
          <DurationInput disabled={!h.time} max={720} value={h.durationMin} placeholder={HABIT_DURATION} start={h.time} onChange={(v) => set({ durationMin: v })} />
        </Field>
      </div>
      <GoalField value={h.goalId} onChange={(v) => set({ goalId: v })} />
      <div className="grid2">
        <Field label="Area"><AreaSelect value={h.areaId} onChange={(v) => set({ areaId: v })} /></Field>
        <Field label="Times per day" hint="e.g. 8 for glasses of water"><NumberInput min={1} max={50} value={h.target} onChange={(v) => set({ target: v ?? 1 })} /></Field>
      </div>
      <Field label="Colour"><div className="swatches habit-swatches">{COLORS.map((c) => <button key={c} type="button" aria-label={`Colour ${c}`} className={h.color === c ? 'swatch on' : 'swatch'} style={{ background: c }} onClick={() => set({ color: c })} />)}</div></Field>
    </Modal>
  )
}

function Heat({ habits, refDate, weeks }: { habits: Habit[]; refDate: string; weeks: number }) {
  const cols = useMemo(() => heatmap(habits, refDate, weeks), [habits, refDate, weeks])
  return (
    <div className="heat" role="img" aria-label={`Habit heatmap for the last ${weeks} weeks`}>
      <div className="heat-days">{['M', '', 'W', '', 'F', '', 'S'].map((d, i) => <span key={i}>{d}</span>)}</div>
      {cols.map((c, w) => (
        <div key={w} className="heat-col">
          {w % 4 === 0 && <span className="heat-month">{nice(c[0].date).split(' ')[1]}</span>}
          {c.map((x) => <span key={x.date} className={`heat-cell l${x.level} ${x.future ? 'future' : ''} ${x.planned ? '' : 'rest'} ${x.date === refDate ? 'today' : ''}`} title={`${nice(x.date, true)}: ${Math.round(x.ratio * 100)}%`} />)}
        </div>
      ))}
    </div>
  )
}

/** Last 7 days of a habit: seven 40px buttons from 600px; on phones one strip that opens a sheet of 44px buttons. */
function WeekStrip({ h, week, tap }: { h: Habit; week: string[]; tap: (h: Habit, d: string) => void }) {
  const roomy = useMedia('(min-width: 600px)')
  const [open, setOpen] = useState(false)
  const btn = useRef<HTMLButtonElement>(null)
  const cls = (d: string) => `${doneOn(h, d) ? 'on' : countOn(h, d) ? 'part' : ''} ${plannedOn(h, d) ? '' : 'rest'}`
  const day = (d: string, c: string) => (
    <button key={d} className={`${c} ${cls(d)} ${d === week[week.length - 1] ? 'today' : ''}`} title={nice(d)} aria-label={`${nice(d)}: ${doneOn(h, d) ? 'done' : 'not done'}`} aria-pressed={doneOn(h, d)}
      onClick={() => tap(h, d)}>{DAYS[new Date(d + 'T12:00').getDay()]}</button>
  )
  if (roomy) return <span className="habit-week" role="group" aria-label="Last 7 days">{week.map((d) => day(d, 'hw'))}</span>
  return (
    <span className="habit-week">
      <button ref={btn} type="button" className="hw-strip" aria-label="Edit last 7 days" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {week.map((d) => (
          <span key={d} className={`hw-dot ${cls(d)} ${d === week[week.length - 1] ? 'today' : ''}`}><i>{DAYS[new Date(d + 'T12:00').getDay()]}</i><b /></span>
        ))}
      </button>
      {open && (
        <Popover anchor={btn} label={`Last 7 days of ${h.name}`} focusInside className="hw-pop" onClose={(r) => { setOpen(false); if (r) btn.current?.focus() }}>
          <div className="hw-sheet" role="group" aria-label={`Last 7 days of ${h.name}`}>
            <h3 className="sub-title">{h.name}</h3>
            <div className="hw-sheet-row" data-cols="7">{week.map((d) => day(d, 'hw hw-lg'))}</div>
            <p className="muted small">Tap a day to check it in or take it back.</p>
          </div>
        </Popover>
      )}
    </span>
  )
}

function Habits() {
  const heatWeeks = useMedia('(min-width: 600px)') ? 18 : 12
  const { state, update, focus } = useApp()
  const ref = today()
  const [edit, setEdit] = useState<Habit | null | undefined>()
  const [showArchived, setShowArchived] = useState(false)
  const [pick, setPick] = useState<string | undefined>(focus && focus !== 'timer' && focus !== 'review' && focus !== 'goals' && (state.habits ?? []).some((h) => h.id === focus) ? focus : undefined)
  const habits = (state.habits ?? []).filter((h) => !!h.archived === showArchived)
  const todays = habits.filter((h) => plannedOn(h, ref))
  const doneCount = todays.filter((h) => doneOn(h, ref)).length
  const week = Array.from({ length: 7 }, (_, i) => addDays(ref, i - 6))
  const tap = (h: Habit, d: string, step = 1) => update((x) => { const i = x.habits.findIndex((y) => y.id === h.id); x.habits[i] = checkIn(x.habits[i], d, step) })
  const heatFor = pick ? habits.filter((h) => h.id === pick) : habits
  usePageAdd(showArchived ? null : 'New habit', () => setEdit(null))
  return (
    <>
      <div className="toolbar">
        {habits.length > 0 && <h2 className="section-title">{showArchived ? 'Archived' : <>Today <span className="count">{doneCount}/{todays.length}</span></>}</h2>}
        <span className="spacer" />
        {(state.habits ?? []).some((h) => h.archived) && <button className="btn ghost sm" onClick={() => setShowArchived(!showArchived)}>{showArchived ? 'Active' : 'Archived'}</button>}
      </div>
      {habits.length === 0 ? (
        showArchived ? <Empty title="No archived habits" text="Habits you archive are kept here." icon="repeat" /> : <Empty place="track-habits" action={{ onClick: () => setEdit(null) }} />
      ) : (
        <>
        <p className="cap muted habit-cap">Last 7 days, ending today</p>
        <ul className="habit-list">
          {habits.map((h, k) => {
            const sk = streak(h, ref)
            const c = countOn(h, ref)
            const planned = plannedOn(h, ref)
            const done = doneOn(h, ref)
            return (
              <li key={h.id} className={`habit enter ${done ? 'done' : ''} ${planned ? '' : 'rest'}`} style={{ ...stagger(k), ['--hc' as string]: h.color }}>
                <button className="habit-check" aria-label={done ? `Undo ${h.name} today` : `Mark ${h.name} done today`} onClick={() => tap(h, ref)} disabled={!planned && !c}>
                  {h.target > 1 ? <Ring pct={c / h.target} size={40} stroke={4}><b>{c}</b></Ring> : <span className="habit-box">{done && <LineIcon name="check" size={22} />}</span>}
                </button>
                <button className="habit-main linklike" onClick={() => setEdit(h)}>
                  <b>{h.name}</b>
                  <small><AreaDot id={h.areaId} sep />{planned ? (h.target > 1 ? `${c} of ${h.target} today` : done ? 'Done today' : 'Not yet today') : 'Rest day'}{h.time ? ` · ${labelTime(toMin(h.time))}` : ''}{h.days?.length ? ` · ${h.days.map((d) => DAY_NAMES[d]).join(' ')}` : ''}{h.goalId ? <> · <GoalChip id={h.goalId} /></> : null}</small>
                </button>
                <span className={`streak ${sk.current ? 'hot' : ''}`} title={`Best: ${sk.best} days`}><LineIcon name="flame" size={18} /><b>{sk.current}</b></span>
                <MoreMenu className="habit-more" label={`More actions for ${h.name}`} items={[
                  { label: 'One less', icon: 'minus', hidden: !(h.target > 1 && planned && c > 0), onClick: () => tap(h, ref, -1) },
                  { label: 'Edit', icon: 'file', onClick: () => setEdit(h) },
                  { label: h.archived ? 'Restore' : 'Archive', icon: 'box', onClick: () => update((x) => { const y = x.habits.find((z) => z.id === h.id); if (y) y.archived = !y.archived }) },
                ]} />
                <WeekStrip h={h} week={week} tap={tap} />
              </li>
            )
          })}
        </ul>
        </>
      )}
      {habits.length > 0 && (
        <div className="card enter heat-card">
          <div className="toolbar"><h3 className="sub-title">Last {heatWeeks} weeks</h3><span className="spacer" />
            <Select value={pick ?? ''} onChange={(e) => setPick(e.target.value || undefined)} aria-label="Habit">
              <option value="">All habits</option>{habits.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
            </Select>
          </div>
          <Heat habits={heatFor} refDate={ref} weeks={heatWeeks} />
          <div className="heat-legend"><span>Less</span>{[0, 1, 2, 3, 4].map((l) => <span key={l} className={`heat-cell l${l}`} />)}<span>More</span>
            {pick && (() => { const h = habits.find((x) => x.id === pick); if (!h) return null; const s = streak(h, ref); return <span className="spacer-left">Current streak <b>{s.current}</b> · best <b>{s.best}</b></span> })()}
          </div>
        </div>
      )}
      {edit !== undefined && <HabitForm habit={edit ?? undefined} onClose={() => setEdit(undefined)} />}
    </>
  )
}

/* ---------- Focus timer ---------- */

function FocusView() {
  const { state, update } = useApp()
  const f = useFocus()
  const s = state.settings
  const ref = today()
  const total = lengthMs(f.timer.mode, s)
  const pct = 1 - f.left / total
  const tasks = state.tasks.filter((t) => t.status === 'active').sort((a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999')).slice(0, 80)
  const task = state.tasks.find((t) => t.id === f.timer.taskId)
  const sessions = (state.focusSessions ?? [])
  const todayList = sessions.filter((x) => today(new Date(x.start)) === ref)
  const byTask = minutesByTask(sessions)
  const ringSize = useMedia('(max-width: 359px)') ? 190 : 232
  const label = f.timer.mode === 'focus' ? 'Focus' : f.timer.mode === 'short' ? 'Short break' : 'Long break'
  const weekFrom = weekStart(ref)
  const weekMin = sessions.filter((x) => today(new Date(x.start)) >= weekFrom).reduce((n, x) => n + x.minutes, 0)
  return (
    <div className="focus-wrap">
      <div className={`card focus-card mode-${f.timer.mode}`}>
        <span className="focus-mode">{label}</span>
        <Ring pct={pct} size={ringSize} stroke={6} tone={f.timer.mode === 'focus' ? 'brand' : 'ok'}>
          <b className="focus-clock">{fmtClock(f.left)}</b>
          <small>{task ? task.title : f.timer.mode === 'focus' ? 'No task picked' : 'Stand up, stretch, drink water'}</small>
        </Ring>
        {!f.active && <LengthPicker mode={f.timer.mode} value={Math.round(total / 60_000)} onPick={f.setLength} />}
        <span className="rounds" aria-label={`Round ${(f.timer.round % ROUNDS) + 1} of ${ROUNDS}`}>{Array.from({ length: ROUNDS }, (_, i) => <i key={i} className={i < f.timer.round % ROUNDS ? 'on' : ''} />)}</span>
        <div className="focus-btns">
          {f.timer.running
            ? <button className="btn primary big" onClick={f.pause}><LineIcon name="pause" size={20} /> Pause</button>
            : <button className="btn primary big" onClick={() => f.start()}><LineIcon name="play" size={20} /> {f.active ? 'Resume' : 'Start'}</button>}
          {f.timer.mode === 'focus' && f.active && <button className="btn ghost" onClick={f.stop}><LineIcon name="stop" size={18} /> Stop and save</button>}
          {f.timer.mode !== 'focus' && <button className="btn ghost" onClick={f.skip}><LineIcon name="skip" size={18} /> Skip break</button>}
          {f.active && <button className="btn ghost" onClick={f.reset}>Reset</button>}
        </div>
        <Field label="Working on">
          <Select value={f.timer.taskId ?? ''} onChange={(e) => f.setTask(e.target.value || undefined)}>
            <option value="">No task (just focus)</option>
            {tasks.map((t) => <option key={t.id} value={t.id}>{t.title}{byTask.get(t.id) ? ` (${fmtDuration(byTask.get(t.id)!)})` : ''}</option>)}
          </Select>
        </Field>
        {task && f.timer.mode !== 'focus' && <button className="btn ghost sm" onClick={() => { update((d) => { const i = d.tasks.findIndex((x) => x.id === task.id); d.tasks[i] = completeTask(d.tasks[i], ref) }); f.setTask(undefined) }}><LineIcon name="check" size={16} /> Mark “{task.title}” done</button>}
      </div>
      <div className="focus-side">
        <div className="cards two">
          <div className="card stat"><span className="stat-label">Focused today</span><span className="stat-n"><AnimatedNumber value={focusToday(sessions, ref)} format={(n) => fmtDuration(n)} /></span></div>
          <div className="card stat"><span className="stat-label">This week</span><span className="stat-n"><AnimatedNumber value={weekMin} format={(n) => fmtDuration(n)} /></span></div>
        </div>
        <div className="card">
          <h3 className="sub-title">Today's sessions</h3>
          {todayList.length === 0 ? (sessions.length === 0
            ? <Empty place="track-focus" compact action={{ onClick: () => f.start() }} />
            : <p className="muted small">Sessions you finish (or stop early) are logged here with the real time spent.</p>) : (
            <ul className="mini-list">{todayList.map((x) => <li key={x.id}><span>{new Date(x.start).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span><b>{x.title}</b><span>{fmtDuration(x.minutes)}{x.completed ? '' : ' (stopped)'}</span></li>)}</ul>
          )}
        </div>
        <details className="card">
          <summary className="sub-title">Timer lengths</summary>
          <div className="grid3">
            {([['focusMin', 'Focus', 25], ['shortBreakMin', 'Short break', 5], ['longBreakMin', 'Long break', 15]] as const).map(([k, l, dv]) => (
              <Field key={k} label={l}><NumberInput min={1} max={180} unit="min" value={s[k] ?? dv} onChange={(v) => update((d) => { d.settings[k] = v ?? dv })} /></Field>
            ))}
          </div>
          <p className="hint">A long break comes after every {ROUNDS} focus sessions. The timer keeps running when you switch pages; you get an alert when it ends.</p>
        </details>
      </div>
    </div>
  )
}

/** Set the timer to any length before you start: quick picks plus - and + (5 min steps). */
function LengthPicker({ mode, value, onPick }: { mode: 'focus' | 'short' | 'long'; value: number; onPick: (min: number) => void }) {
  const picks = mode === 'focus' ? [15, 25, 45, 60] : mode === 'short' ? [3, 5, 10] : [10, 15, 20, 30]
  const step = (d: number) => onPick(d > 0 ? Math.floor(value / 5) * 5 + 5 : Math.max(1, Math.ceil(value / 5) * 5 - 5))
  return (
    <div className="focus-len" role="group" aria-label="Timer length">
      <div className="focus-len-step">
        <button type="button" className="icon-btn" aria-label="5 minutes less" onClick={() => step(-1)} disabled={value <= 1}><LineIcon name="minus" size={18} /></button>
        <span className="focus-len-val"><b>{value}</b> min</span>
        <button type="button" className="icon-btn" aria-label="5 minutes more" onClick={() => step(1)} disabled={value >= 240}><LineIcon name="plus" size={18} /></button>
      </div>
      <div className="focus-len-chips">
        {picks.map((m) => <button type="button" key={m} className={`chip ${m === value ? 'on' : ''}`} aria-pressed={m === value} onClick={() => onPick(m)}>{m >= 60 && m % 60 === 0 ? `${m / 60} h` : m > 60 ? `${Math.floor(m / 60)} h ${m % 60}` : `${m} min`}</button>)}
      </div>
    </div>
  )
}

/* ---------- Weekly review ---------- */

function ReviewView() {
  const { state, update, toast, open, go } = useApp()
  const ref = today()
  const [from, setFrom] = useState(weekStart(ref))
  const r = useMemo(() => weekReview(state, from, ref), [state, from, ref])
  const cur = state.settings.currency
  const note = state.reviews?.find((x) => x.id === from)?.notes ?? ''
  const delta = Math.round((r.rate - r.prevRate) * 100)
  const maxCat = Math.max(1, ...r.byCategory.map((c) => c.focusMin + c.taskMin))
  const compact = useMedia('(max-width: 599px)')
  const [picking, setPicking] = useState<{ id: string; title: string } | null>(null)
  const move = (id: string, date: string) => { const cur = state.tasks.find((x) => x.id === id); if (!cur) return; const n = moveTask(cur, date, 'review'); update((d) => { const i = d.tasks.findIndex((x) => x.id === id); if (i >= 0) d.tasks[i] = n }); offerAfterPush(n, { update, go, toast }) }
  const nothingYet = r.planned === 0 && r.sessions === 0 && r.spent === 0 && r.habits.planned === 0
  return (
    <div className="wk-review">
      <div className="period">
        <span className="period-nav">
          <button className="btn ghost sm" aria-label="Previous week" onClick={() => setFrom(addDays(from, -7))}><LineIcon name="chevLeft" size={18} /></button>
          <b className="period-range">{rangeLabel(from, addDays(from, 6), 'week')}</b>
          <button className="btn ghost sm" aria-label="Next week" disabled={from >= weekStart(ref)} onClick={() => setFrom(addDays(from, 7))}><LineIcon name="chevRight" size={18} /></button>
        </span>
      </div>
      {nothingYet && <Empty place="track-review" action={{ onClick: () => window.dispatchEvent(new CustomEvent('remember:add', { detail: 'task' })) }} />}
      <div className="stat-card enter" style={stagger(0)}>
        <div className="stat"><span className="stat-label">Done of planned</span><span className="stat-n">{Math.round(r.rate * 100)}%</span>{r.prevRate || delta ? <span className={delta < 0 ? 'cap down' : 'cap'}>{delta >= 0 ? '+' : ''}{delta} vs last week</span> : <span className="cap">{r.done} of {r.planned}</span>}</div>
        <div className="stat"><span className="stat-label">Done</span><span className="stat-n">{r.done}<small> / {r.planned}</small></span><span className="cap">{r.onTime} on time{r.skipped ? ` · ${r.skipped} skipped` : ''}</span></div>
        <div className="stat"><span className="stat-label">Focus time</span><span className="stat-n">{fmtDuration(r.focusMin)}</span><span className="cap">{r.sessions} session{r.sessions === 1 ? '' : 's'}</span></div>
        <div className="stat"><span className="stat-label">Habits</span><span className="stat-n">{r.habits.planned ? Math.round((r.habits.done / r.habits.planned) * 100) : 0}%</span><span className="cap">{r.habits.done} of {r.habits.planned} check-ins</span></div>
      </div>
      <div className="two-col">
        <div className="card enter" style={stagger(4)}>
          <h3 className="sub-title">Time by category</h3>
          {r.byCategory.length === 0 ? <p className="muted empty-line">Finish timed tasks or use the focus timer to see your time here.</p> : (
            <div className="bars">{r.byCategory.map((c) => (
              <div key={c.id} className="bar-row">
                <span className="bar-label"><span className="dot" style={{ background: c.color }} />{c.name}</span>
                <span className="bar-track stack"><span style={{ width: `${(c.focusMin / maxCat) * 100}%`, background: c.color }} /><span className="ghosted" style={{ width: `${(c.taskMin / maxCat) * 100}%`, background: c.color }} /></span>
                <span className="bar-val">{fmtDuration(c.focusMin + c.taskMin)}</span>
              </div>
            ))}</div>
          )}
          {r.byCategory.length > 0 && <p className="hint">Solid: focus timer. Faded: scheduled tasks you finished.</p>}
          <div className="spend-line"><span>Spent this week</span><b>{money(r.spent, cur)}</b><small className={r.spent <= r.prevSpent ? 'cap' : 'cap down'}>{r.prevSpent ? `${r.spent <= r.prevSpent ? '' : '+'}${Math.round(((r.spent - r.prevSpent) / r.prevSpent) * 100)}% vs last week` : ''}</small></div>
        </div>
        <div className="card enter" style={stagger(5)}>
          <div className="toolbar"><h3 className="sub-title">Missed <span className="count">{r.missed.length}</span></h3><span className="spacer" />
            {r.missed.length > 0 && <button className="btn ghost sm" onClick={() => open?.({ kind: 'autoplan', taskIds: r.missed.map((m) => m.taskId), days: 7 })}><LineIcon name="wand" size={16} /> Auto-plan all</button>}</div>
          {r.missed.length === 0 ? <p className="muted small">Nothing missed. Well done.</p> : (
            <ul className="missed">{r.missed.map((m) => (
              <li key={m.taskId}>
                <span><b>{m.title}</b><small>was due {nice(m.date)}</small></span>
                <span className="row-actions">
                  <button className="btn sm primary-ghost" onClick={() => { move(m.taskId, addDays(ref, 1)); toast('Moved to tomorrow') }}>Tomorrow</button>
                  {compact ? <MoreMenu label={`More actions for ${m.title}`} items={[
                    { label: 'Pick date', icon: 'calendar', onClick: () => setPicking({ id: m.taskId, title: m.title }) },
                    { label: 'Someday', icon: 'clock', onClick: () => { update((d) => { const t = d.tasks.find((x) => x.id === m.taskId); if (t) t.someday = true }); toast('Moved to Someday') } },
                    { label: 'Done', icon: 'check', onClick: () => { update((d) => { const i = d.tasks.findIndex((x) => x.id === m.taskId); d.tasks[i] = completeTask(d.tasks[i], ref) }); toast('Marked done') } },
                  ]} /> : <>
                  <DateButton min={ref} label={`Move ${m.title} to`} onPick={(v) => { move(m.taskId, v); toast(`Moved to ${nice(v)}`) }}>Pick date</DateButton>
                  <MoreMenu label={`More actions for ${m.title}`} items={[
                    { label: 'Someday', icon: 'clock', onClick: () => { update((d) => { const t = d.tasks.find((x) => x.id === m.taskId); if (t) t.someday = true }); toast('Moved to Someday') } },
                    { label: 'Done', icon: 'check', onClick: () => { update((d) => { const i = d.tasks.findIndex((x) => x.id === m.taskId); d.tasks[i] = completeTask(d.tasks[i], ref) }); toast('Marked done') } },
                  ]} /></>}
                </span>
              </li>
            ))}</ul>
          )}
        </div>
      </div>
      {picking && <Modal title={`Move to a new date`} onClose={() => setPicking(null)}>
        <p className="muted">{picking.title}</p>
        <DateInput min={ref} label={`Move ${picking.title} to`} onChange={(v) => { if (!v) return; move(picking.id, v); toast(`Moved to ${nice(v)}`); setPicking(null) }} />
      </Modal>}
      <StuckSection />
      <div className="card enter" style={stagger(6)}>
        <h3 className="sub-title">Notes for this week</h3>
        <textarea rows={3} value={note} placeholder="What went well? What will you change next week?"
          onChange={(e) => update((d) => { d.reviews = (d.reviews ?? []).filter((x) => x.id !== from); if (e.target.value) d.reviews.push({ id: from, notes: e.target.value }) })} />
      </div>
    </div>
  )
}

export default function Track() {
  const { focus, state } = useApp()
  const [view, setView] = useState<'habits' | 'focus' | 'review' | 'goals' | 'balance' | 'insights'>(focus === 'insights' ? 'insights' : focus === 'timer' ? 'focus' : focus === 'review' ? 'review' : focus === 'goals' || (focus && (state.goals ?? []).some((g) => g.id === focus)) ? 'goals' : 'habits')
  return (
    <div className="page narrow">
      <div className="toolbar">
        <SubNav label="Track sections" value={view} onChange={setView} show={{ phone: 3, tablet: 6, wide: 6 }}
          items={[['habits', 'Habits'], ['goals', 'Goals'], ['focus', 'Focus'], ['review', 'Week review'], ['balance', 'Balance'], ['insights', 'Insights']] as const} />
      </div>
      <div key={view} className="fade-in">{view === 'habits' ? <Habits /> : view === 'goals' ? <Suspense fallback={null}><Goals /></Suspense> : view === 'focus' ? <FocusView /> : view === 'balance' ? <Suspense fallback={null}><Balance /></Suspense> : view === 'insights' ? <Suspense fallback={null}><Insights onBalance={() => setView('balance')} /></Suspense> : <ReviewView />}</div>
    </div>
  )
}
