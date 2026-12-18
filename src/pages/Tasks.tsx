import { useEffect, useState } from 'react'
import { nice, relative, today, type Unit } from '../lib/dates'
import { anchorDayOf, completeTask, taskStatus, uid, undoComplete } from '../lib/engine'
import { clashesForTask, describeClash, nextFreeSlot, niceTime, recurrenceToRepeat } from '../lib/schedule'
import type { Priority, Task } from '../lib/types'
import { CategorySelect, Empty, Field, LineIcon, Modal, OffsetsInput, Pill, money, num, stagger, useApp, useMedia, usePageAdd, ask } from '../ui'
import { MoreMenu } from '../popover'
import './tasks.css'
import './wp3.css'
import { SubNav } from '../subnav'
import { ClashDialog, ImportPlan, PlansSection } from './Plans'
import { TaskExtras } from './TaskExtras'
import TaskBlockers from './TaskBlockers'
import { AreaSelect } from '../AreaBits'
import { blockerLine, dropBlocker, notifyDone } from '../lib/blocking'
import { openBlockers } from '../lib/taskflow'
import { AmountInput, DateInput, DateTimeInput, DurationInput, NumberInput, TimeInput, Select } from '../inputs'
import { formatTime, hmToMin, minToHm } from '../lib/inputs'
import { allTags } from '../lib/search'
import { GoalField } from '../goalBits'
import { PdfModal } from './ExportModals'
import { TaskSteps, CardSteps } from '../TaskSteps'
import { stepProgress } from '../lib/steps'
import { InboxTools } from './Inbox'
import { TASK_TABS, bringBack, inboxCount, listFor, waitingCount, waitingLine, type TaskTab } from '../lib/inbox'
import TaskWaiting, { WaitingDialog, canWait, useGotIt } from './TaskWaiting'
import { aimDate, bufferOf, bufferState } from '../lib/buffer'
import { moveTask, pushCount } from '../lib/taskflow'
import { describePush } from '../lib/pushes'
import { offerAfterPush } from '../PushOffer'
import { ActualTime } from './ActualTime'
import { focusMinutesFor } from '../lib/estimates'
import { SaveAsTemplate, TemplatePicker } from './Templates'
import { criticalTasks, scoreTask } from '../lib/critical'
import { CritMark } from '../CritMark'
import { visibleAreas } from '../lib/areas'
import AreaPage from './AreaPage'
import './area.css'

export function TaskForm({ task, onClose, presetAssetId, preset }: { task?: Task; onClose: () => void; presetAssetId?: string; preset?: Partial<Task> }) {
  const { state, update, toast, go } = useApp()
  const [t, setT] = useState<Task>(
    task ?? {
      id: uid(), title: '', priority: 'medium', status: 'active', dueDate: today(), reminders: state.settings.taskReminders,
      history: [], createdAt: today(), assetId: presetAssetId, ...preset,
    },
  )
  const [repeat, setRepeat] = useState(!!t.recurrence)
  const [aimed, setAimed] = useState(false)
  // "More details" starts open when any optional field already has a value, so nothing filled in is hidden
  const [moreOpen] = useState(() => !!(t.categoryId || t.areaId || t.priority !== 'medium' || t.waiting || t.recurrence || t.assetId
    || t.blockedBy?.length || t.goalId || t.notes || t.steps?.length || t.tags?.length || t.amount || t.attachments?.length
    || JSON.stringify(t.reminders ?? []) !== JSON.stringify(state.settings.taskReminders ?? [])))
  const set = (p: Partial<Task>) => setT((x) => ({ ...x, ...p }))
  const r = t.recurrence ?? { every: 1, unit: 'month' as Unit, anchor: 'schedule' as const }

  const [clash, setClash] = useState<{ out: Task; text: string } | null>(null)
  const build = (): Task => {
    const rec = repeat ? { ...r, anchorDay: t.dueDate ? anchorDayOf(t.dueDate) : undefined } : undefined
    if (rec && !(rec.every === 1 && rec.unit === 'day')) delete rec.weekdays
    // a time without a date would never show on the calendar, so it goes on today
    const dueDate = t.dueTime && !t.dueDate ? today() : t.dueDate
    // T4: editing to a later date counts as a push
    const pushed = task && task.dueDate && dueDate && dueDate > task.dueDate ? moveTask(task, dueDate, 'edit').pushes : t.pushes
    return { ...t, pushes: pushed, dueDate, title: t.title.trim(), recurrence: rec, planRepeat: t.planId ? recurrenceToRepeat(rec) : t.planRepeat }
  }
  const save = (force?: Task) => {
    if (!t.title.trim()) return
    const out = force ?? build()
    if (!force) {
      const c = out.status === 'active' ? clashesForTask(state, out) : []
      if (c.length) { setClash({ out, text: describeClash(c[0]) + (c.length > 1 ? ` (and ${c.length - 1} more time${c.length > 2 ? 's' : ''})` : '') }); return }
    }
    update((d) => {
      const i = d.tasks.findIndex((x) => x.id === out.id)
      if (i >= 0) d.tasks[i] = out
      else d.tasks.unshift(out)
    })
    toast(task ? 'Task saved' : 'Task added')
    if (task && out.pushes !== task.pushes) offerAfterPush(out, { update, go, toast })
    onClose()
  }

  return (
    <Modal title={task ? 'Edit task' : 'New task'} onClose={onClose}
      footer={<>
        {task && <button className="btn danger ghost" onClick={async () => { if (await ask({ title: 'Delete this task?', body: 'Its history is deleted too.', ok: 'Delete', danger: true })) { update((d) => { d.tasks = d.tasks.filter((x) => x.id !== t.id); dropBlocker(d.tasks, t.id) }); toast('Task deleted'); onClose() } }}>Delete</button>}
        <SaveAsTemplate task={t} />
        <span className="spacer" />
        <button className="btn ghost" onClick={onClose}>Cancel</button>
        <button className="btn primary" onClick={() => save()} disabled={!t.title.trim()}>Save</button>
      </>}>
      <Field label="What needs doing?"><input value={t.title} onChange={(e) => set({ title: e.target.value })} placeholder="e.g. Pay property tax" /></Field>
      <div className="grid2">
        <Field label="Due date"><DateInput optional value={t.dueDate} onChange={(v) => set({ dueDate: v })} /></Field>
        <Field label="Time (optional)"><TimeInput optional value={t.dueTime} onChange={(v) => set({ dueTime: v })} /></Field>
        <Field label="Length" hint={t.dueTime ? `Ends ${formatTime(minToHm(hmToMin(t.dueTime) + (t.durationMin ?? state.settings.defaultDurationMin ?? 60)))}, used to warn you about clashes` : 'Add a time to check clashes'}><DurationInput value={t.durationMin} onChange={(v) => set({ durationMin: v })} placeholder={state.settings.defaultDurationMin ?? 60} start={t.dueTime} /></Field>
        <Field label="Deadline (optional)" hint={aimed ? `Aim date is set ${bufferOf(state.settings.bufferDays)} days earlier` : 'Shows overdue once this passes'}><DateTimeInput optional label="Deadline" value={t.deadline ? (t.deadline.length === 10 ? t.deadline + 'T23:59' : t.deadline) : undefined} onChange={(v) => {
          const fill = v && !task && (!t.dueDate || t.dueDate === today()) && bufferOf(state.settings.bufferDays) > 0
          if (fill) setAimed(true)
          set(fill ? { deadline: v, dueDate: aimDate(v!, state.settings.bufferDays) } : { deadline: v })
        }} /></Field>
      </div>
      <details className="form-more" open={moreOpen}>
      <summary>More details</summary>
      <div className="form-more-body">
      <div className="grid2">
        <Field label="Category"><CategorySelect value={t.categoryId} onChange={(v) => set({ categoryId: v })} /></Field>
        <Field label="Area"><AreaSelect value={t.areaId} onChange={(v) => set({ areaId: v })} /></Field>
        <Field label="Priority">
          <Select value={t.priority} onChange={(e) => set({ priority: e.target.value as Priority })}>
            <option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option><option value="urgent">Urgent</option>
          </Select>
        </Field>
      </div>
      <TaskWaiting t={t} set={set} />
      <label className="check"><input type="checkbox" checked={repeat} onChange={(e) => setRepeat(e.target.checked)} /> Repeats</label>
      {repeat && (
        <div className="repeat-box">
          <span>Every</span>
          <NumberInput label="Every how many" min={1} max={999} value={r.every} onChange={(v) => set({ recurrence: { ...r, every: v ?? 1 } })} />
          <Select value={r.unit} onChange={(e) => set({ recurrence: { ...r, unit: e.target.value as Unit } })}>
            <option value="day">days</option><option value="week">weeks</option><option value="month">months</option><option value="year">years</option>
          </Select>
          <Select value={r.anchor} onChange={(e) => set({ recurrence: { ...r, anchor: e.target.value as 'schedule' | 'completion' } })}>
            <option value="schedule">on a fixed schedule</option>
            <option value="completion">after I complete it</option>
          </Select>
          {r.every === 1 && r.unit === 'day' && (
            <Select value={r.weekdays?.length === 5 ? 'wd' : r.weekdays?.length === 2 ? 'we' : ''} onChange={(e) => set({ recurrence: { ...r, weekdays: e.target.value === 'wd' ? [1, 2, 3, 4, 5] : e.target.value === 'we' ? [0, 6] : undefined } })}>
              <option value="">every day</option><option value="wd">weekdays only</option><option value="we">weekends only</option>
            </Select>
          )}
        </div>
      )}
      <Field label="Remind me (days before)" hint="0 = on the day. Several allowed, e.g. 30, 7, 1"><OffsetsInput value={t.reminders} onChange={(v) => set({ reminders: v })} /></Field>
      <Field label="Linked asset">
        <Select value={t.assetId ?? ''} onChange={(e) => set({ assetId: e.target.value || undefined })}>
          <option value="">None</option>
          {state.assets.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </Select>
      </Field>
      <TaskBlockers t={t} set={set} />
      <GoalField value={t.goalId} onChange={(v) => set({ goalId: v })} />
      <Field label="Notes"><textarea rows={3} value={t.notes ?? ''} onChange={(e) => set({ notes: e.target.value || undefined })} /></Field>
      <TaskSteps t={t} set={set} />
      <TaskExtras t={t} set={set} />
      </div>
      </details>
      {clash && (
        <ClashDialog single count={1} sample={clash.text}
          onKeep={() => { const o = clash.out; setClash(null); save(o) }}
          onMove={() => {
            const slot = nextFreeSlot(state, clash.out)
            const o = clash.out
            setClash(null)
            if (!slot) { toast('No free slot found in the next 2 weeks'); return }
            set({ dueDate: slot.date, dueTime: slot.time })
            toast(`Moved to ${nice(slot.date)} ${niceTime(slot.time)}`)
            save({ ...o, dueDate: slot.date, dueTime: slot.time })
          }}
          onCancel={() => setClash(null)} />
      )}
      {task && (task.history.length > 0 || pushCount(task) > 0) && (
        <div>
          <h3 className="sub-title">History</h3>
          <ul className="history">
            {(task.pushes ?? []).map((p, i) => <li key={'p' + i}>{describePush(p, (s) => nice(s, true))}</li>)}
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
  const { state, update, toast } = useApp()
  const [date, setDate] = useState(today())
  const [cost, setCost] = useState('')
  const [notes, setNotes] = useState('')
  const [actual, setActual] = useState<number | undefined>(() => focusMinutesFor(state, task.id) || undefined)
  return (
    <Modal title={`Complete: ${task.title}`} onClose={onClose}
      footer={<><span className="spacer" /><button className="btn ghost" onClick={onClose}>Cancel</button>
        <button className="btn primary" onClick={() => {
          update((d) => { const i = d.tasks.findIndex((x) => x.id === task.id); d.tasks[i] = completeTask(d.tasks[i], date, { cost: num(cost), notes: notes || undefined, ...(task.durationMin ? { estimateMin: task.durationMin, actualMin: actual } : {}) }) })
          const undo = () => update((d) => { const i = d.tasks.findIndex((x) => x.id === task.id); d.tasks[i] = undoComplete(d.tasks[i]) })
          toast('Marked done', undo)
          notifyDone(state.tasks, task.id, toast, undo)
          onClose()
        }}>Mark done</button></>}>
      <div className="grid2">
        <Field label="Done on"><DateInput past value={date} max={today()} onChange={(v) => v && setDate(v)} /></Field>
        <Field label="Cost (optional)"><AmountInput currency={state.settings.currency} value={num(cost)} onChange={(v) => setCost(v === undefined ? '' : String(v))} /></Field>
      </div>
      <Field label="Notes"><input value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      {task.durationMin && <ActualTime value={actual} onChange={setActual} />}
    </Modal>
  )
}

export default function Tasks() {
  const { state, update, toast, focus, open } = useApp()
  const [tag, setTag] = useState<string | undefined>()
  const tags = allTags(state)
  const [tab, setTab] = useState<TaskTab>(focus === 'plans' ? 'plans' : focus === 'inbox' ? 'inbox' : 'active')
  const [importing, setImporting] = useState(false)
  const [fromTpl, setFromTpl] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [plan, setPlan] = useState<string>('')
  const paused = new Set(state.plans.filter((p) => p.paused).map((p) => p.id))
  const [cat, setCat] = useState<string | undefined>()
  const [q, setQ] = useState('')
  const [area, setArea] = useState<string | undefined>(focus?.startsWith('area:') ? focus.slice(5) : undefined)
  const [areaOpen, setAreaOpen] = useState(false)
  const [sort, setSort] = useState<'date' | 'importance'>('date')
  const [edit, setEdit] = useState<Task | null>(null)
  const [complete, setComplete] = useState<Task | null>(null)
  const [filtering, setFiltering] = useState(false)
  const [waitFor, setWaitFor] = useState<Task | null>(null)
  const [stepsOpen, setStepsOpen] = useState<Set<string>>(new Set())
  const toggleSteps = (id: string) => setStepsOpen((o) => { const n = new Set(o); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const wide = useMedia('(min-width: 900px)')
  const gotIt = useGotIt()
  const ref = today()
  usePageAdd(tab === 'plans' ? 'Import schedule' : 'New task',
    () => (tab === 'plans' ? setImporting(true) : window.dispatchEvent(new CustomEvent('remember:add', { detail: 'task' }))))

  useEffect(() => {
    const t = focus && state.tasks.find((x) => x.id === focus)
    if (t) setEdit(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus])

  useEffect(() => { if (focus === 'inbox') setTab('inbox') }, [focus])
  useEffect(() => { if (focus?.startsWith('area:')) { setArea(focus.slice(5)); setAreaOpen(false) } }, [focus])
  const areaChips = visibleAreas(state).filter((a) => state.tasks.some((t) => t.areaId === a.id))

  const list = listFor(tab, state.tasks)
    .filter((t) => !plan || t.planId === plan)
    .filter((t) => !cat || t.categoryId === cat)
    .filter((t) => !area || t.areaId === area)
    .filter((t) => !tag || t.tags?.includes(tag))
    .filter((t) => !q || `${t.title} ${t.notes ?? ''} ${(t.tags ?? []).join(' ')}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (tab === 'active' && sort === 'importance' ? scoreTask(b, state, ref).score - scoreTask(a, state, ref).score : 0) || (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999'))
  const nFilters = [cat, plan, area, tag].filter(Boolean).length
  const hideTools = (tab === 'done' || tab === 'archived') && list.length === 0 && nFilters === 0 && !q
  const askDone = async (t: Task) => { const w = openBlockers(t, state.tasks)[0]; if (!w || await ask({ title: 'Still waiting', body: `This task is still waiting on ${w.title}. Mark done anyway?`, ok: 'Mark done' })) setComplete(t) }
  const crit = tab === 'active' ? new Map(criticalTasks(state, ref).map((c) => [c.task.id, c.reasons[0]])) : new Map<string, string>()

  const areaLabel = (t: Task) => (t.areaId ? areaChips.find((a) => a.id === t.areaId)?.name : undefined) ?? state.categories.find((c) => c.id === t.categoryId)?.name ?? ''

  return (
    <div className="page narrow">
      {exporting && <PdfModal initial="tasks" onClose={() => setExporting(false)} />}
      <div className="toolbar">
        <SubNav label="Task lists" value={tab} onChange={setTab} show={{ phone: 3, tablet: 4, wide: 7 }}
          items={TASK_TABS.map((x) => [x, x[0].toUpperCase() + x.slice(1), x === 'inbox' ? inboxCount(state.tasks) : x === 'waiting' ? waitingCount(state.tasks) : undefined] as const)} />
      </div>
      {tab !== 'plans' && !hideTools && (
        <div className="tasks-tools">
          <input className="search" type="search" placeholder="Search tasks" aria-label="Search tasks" value={q} onChange={(e) => setQ(e.target.value)} />
          {wide && <CategorySelect value={cat} onChange={setCat} emptyLabel="All categories" label="Filter by category" />}
          {wide && tab === 'active' && <Select className="crit-sort" value={sort} onChange={(e) => setSort(e.target.value as 'date' | 'importance')} aria-label="Sort"><option value="date">Sort: Date</option><option value="importance">Sort: Importance</option></Select>}
          <button className="btn sm tasks-filter-btn" onClick={() => setFiltering(true)} aria-label={nFilters ? `Filters, ${nFilters} set` : 'Filters'}>
            <LineIcon name="filter" size={18} /> Filters{nFilters > 0 && <span className="tasks-badge">{nFilters}</span>}
          </button>
          <MoreMenu label="More task actions" items={[
            { label: 'From template', icon: 'copy', hidden: tab !== 'active', onClick: () => setFromTpl(true) },
            { label: 'Auto-plan', icon: 'wand', hidden: tab !== 'active', onClick: () => open?.({ kind: 'autoplan' }) },
            { label: 'Export', icon: 'download', onClick: () => setExporting(true) },
          ]} />
        </div>
      )}
      {tab !== 'plans' && !hideTools && nFilters > 0 && (
        <div className="chips tasks-active-filters" role="group" aria-label="Active filters">
          {cat && <button className="chip on" onClick={() => setCat(undefined)} aria-label={`Remove category filter ${state.categories.find((c) => c.id === cat)?.name ?? ''}`}>{state.categories.find((c) => c.id === cat)?.name ?? 'Category'}<LineIcon name="close" size={14} /></button>}
          {plan && <button className="chip on" onClick={() => setPlan('')} aria-label="Remove plan filter">{state.plans.find((p) => p.id === plan)?.name ?? 'Plan'}<LineIcon name="close" size={14} /></button>}
          {area && <button className="chip on" onClick={() => { setArea(undefined); setAreaOpen(false) }} aria-label="Remove area filter">{areaChips.find((a) => a.id === area)?.name ?? 'Area'}<LineIcon name="close" size={14} /></button>}
          {tag && <button className="chip on" onClick={() => setTag(undefined)} aria-label={`Remove tag filter ${tag}`}>#{tag}<LineIcon name="close" size={14} /></button>}
        </div>
      )}
      {filtering && (
        <Modal title="Filter and sort" onClose={() => setFiltering(false)}
          footer={<>{nFilters > 0 && <button className="btn ghost" onClick={() => { setCat(undefined); setPlan(''); setArea(undefined); setAreaOpen(false); setTag(undefined) }}>Clear filters</button>}<span className="spacer" /><button className="btn primary" onClick={() => setFiltering(false)}>Done</button></>}>
          <Field label="Category"><CategorySelect value={cat} onChange={setCat} emptyLabel="All categories" label="Filter by category" /></Field>
          {state.plans.length > 0 && (
            <Field label="Plan">
              <Select value={plan} onChange={(e) => setPlan(e.target.value)} aria-label="Plan">
                <option value="">All plans</option>
                {state.plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </Select>
            </Field>
          )}
          {tab === 'active' && (
            <Field label="Sort">
              <Select value={sort} onChange={(e) => setSort(e.target.value as 'date' | 'importance')} aria-label="Sort"><option value="date">Date</option><option value="importance">Importance</option></Select>
            </Field>
          )}
          {tags.length > 0 && (
            <Field label="Tag">
              <div className="chips tag-filter" role="group" aria-label="Filter by tag">
                {tags.slice(0, 14).map((g) => <button key={g.tag} className={tag === g.tag ? 'chip tag-chip on' : 'chip tag-chip'} aria-pressed={tag === g.tag} onClick={() => setTag(tag === g.tag ? undefined : g.tag)}>#{g.tag}</button>)}
              </div>
            </Field>
          )}
          {areaChips.length > 0 && (
            <Field label="Area">
              <div className="chips arp-chips" role="group" aria-label="Filter by area">
                <button className={!area ? 'chip on' : 'chip'} aria-pressed={!area} onClick={() => setArea(undefined)}>All</button>
                {areaChips.map((a) => <button key={a.id} className={area === a.id ? 'chip on' : 'chip'} aria-pressed={area === a.id} onClick={() => setArea(area === a.id ? undefined : a.id)}><span className="arp-dot" style={{ background: a.color }} aria-hidden />{a.name}</button>)}
              </div>
              {area && <button className="btn ghost sm arp-open" onClick={() => { setFiltering(false); setAreaOpen(true) }}>Open area</button>}
            </Field>
          )}
        </Modal>
      )}
      {areaOpen && area && <AreaPage areaId={area} onBack={() => setAreaOpen(false)} />}
      {fromTpl && <TemplatePicker onClose={() => setFromTpl(false)} />}
      {importing && <ImportPlan onClose={() => setImporting(false)} />}
      {areaOpen && area ? null : tab === 'plans' ? <PlansSection onImport={() => setImporting(true)} /> : list.length === 0 ? <Empty place={tab === 'done' ? 'tasks-done' : tab === 'inbox' ? 'tasks-inbox' : tab === 'archived' ? 'tasks-archived' : 'tasks-active'} action={{ onClick: () => window.dispatchEvent(new CustomEvent('remember:add', { detail: 'task' })) }} /> : (
        <ul className="list">
          {list.map((t, k) => {
            const st = taskStatus(t, ref)
            const isPaused = !!t.planId && paused.has(t.planId)
            return (
              <li key={t.id} className={`row task-row row-${st} enter${openBlockers(t, state.tasks).length ? ' blk-blocked' : ''}`} style={stagger(k)}>
                {t.status === 'active' && tab !== 'inbox'
                  ? <button className="row-check" aria-label={`Mark ${t.title} done`} onClick={() => askDone(t)}><span className="rc-tick"><LineIcon name="check" size={18} /></span></button>
                  : <span className="row-icon" aria-hidden><LineIcon name="check" size={20} /></span>}
                <button className="row-main linklike" onClick={() => setEdit(t)}>
                  <span className="row-title">{t.title}{(t.priority === 'urgent' || t.priority === 'high') && !crit.has(t.id) ? <span className="prio" aria-label="High priority"> !</span> : null}{crit.has(t.id) && <CritMark reason={crit.get(t.id) === "High" ? undefined : crit.get(t.id)} />}</span>
                  <span className="row-sub">
                    {t.recurrence && <span className="row-rep" title="Repeats"><LineIcon name="repeat" size={13} /></span>}
                    {tab === 'waiting' && t.waiting ? waitingLine(t.waiting, (d) => nice(d)) : t.dueDate ? <span className={st === 'overdue' ? 'due-bad' : ''}>{st === 'overdue' ? 'Overdue · ' : ''}{st === 'overdue' ? relative(t.dueDate, ref) : `${nice(t.dueDate)}${t.dueTime ? ' ' + niceTime(t.dueTime) : ''}${st === 'due' ? ' · today' : ''}`}</span> : 'No date'}
                    {areaLabel(t) ? ` · ${areaLabel(t)}` : ''}
                    {stepProgress(t).total > 0 && <> · <span role="button" tabIndex={0} className="stp-meta" aria-expanded={stepsOpen.has(t.id)} aria-label={`${stepProgress(t).done} of ${stepProgress(t).total} steps, show or hide`}
                      onClick={(e) => { e.stopPropagation(); toggleSteps(t.id) }} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); toggleSteps(t.id) } }}>{stepProgress(t).done}/{stepProgress(t).total} steps</span></>}
                    {openBlockers(t, state.tasks).length > 0 && <span className="blk-line">{blockerLine(t, state.tasks)}</span>}
                  </span>
                </button>
                <span className="row-pill">{isPaused ? <span className="pill pill-none">Paused</span> : bufferState(t, ref) === 'buffer' ? <span className="pill wt-pill">Buffer used</span> : st === 'overdue' ? <Pill status={st} /> : null}</span>
                {tab !== 'inbox' && <MoreMenu className="row-more" label={`More actions for ${t.title}`} items={[
                  { label: 'Skip to next', icon: 'skip', hidden: !(t.status === 'active' && t.recurrence), onClick: () => { update((d) => { const i = d.tasks.findIndex((x) => x.id === t.id); d.tasks[i] = completeTask(d.tasks[i], ref, { skipped: true }) }); toast('Skipped to next occurrence') } },
                  { label: t.waiting ? 'Got it' : 'Waiting for…', icon: 'clock', hidden: !canWait(t), onClick: () => (t.waiting ? gotIt(t) : setWaitFor(t)) },
                  { label: 'Bring back', icon: 'undo', hidden: tab !== 'someday', onClick: () => update((d) => { const i = d.tasks.findIndex((x) => x.id === t.id); d.tasks[i] = bringBack(d.tasks[i]) }) },
                  { label: 'Reopen', icon: 'undo', hidden: t.status !== 'done', onClick: () => update((d) => { d.tasks.find((x) => x.id === t.id)!.status = 'active' }) },
                  { label: 'Archive', icon: 'box', hidden: t.status === 'archived', onClick: () => { update((d) => { d.tasks.find((x) => x.id === t.id)!.status = 'archived' }); toast('Archived', () => update((d) => { d.tasks.find((x) => x.id === t.id)!.status = t.status })) } },
                  { label: 'Restore', icon: 'undo', hidden: t.status !== 'archived', onClick: () => update((d) => { d.tasks.find((x) => x.id === t.id)!.status = 'active' }) },
                ]} />}
                <CardSteps t={t} open={stepsOpen.has(t.id)} />
                {tab === 'inbox' && <InboxTools task={t} />}
              </li>
            )
          })}
        </ul>
      )}
      {edit && <TaskForm task={edit} onClose={() => setEdit(null)} />}
      {waitFor && <WaitingDialog task={waitFor} onClose={() => setWaitFor(null)} />}
      {complete && <CompleteModal task={complete} onClose={() => setComplete(null)} />}
    </div>
  )
}
