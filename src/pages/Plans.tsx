import { useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { addDays, nice, today } from '../lib/dates'
import {
  AI_PROMPT, COLS, TEMPLATE_CSV, applyPlanSwitches, blankRow, buildPlan, defaultOptions, exportPlanCSV, findReplace, parseCSV,
  planCycleDays, planProgress, readFileToRows, resolveRow, shiftPlan, shiftRows, tableToRows,
  type Col, type EditRow, type ImportOptions, type Resolved,
} from '../lib/planImport'
import {
  HORIZON_DAYS, describeClash, niceStamp, findClashes, nextFreeSlot, planRecurrence, stateBlocks, taskBlocks, type Block, type Clash,
} from '../lib/schedule'
import type { Plan, State, Task } from '../lib/types'
import { Empty, Field, IconText, LineIcon, Modal, Progress, stagger, useApp, ask } from '../ui'
import { DateInput, DurationInput, NumberInput, TimeInput, Select } from '../inputs'

function download(name: string, text: string, type = 'text/csv') {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

async function copy(text: string) {
  try { await navigator.clipboard.writeText(text); return true } catch { return false }
}

/** A plan-shaped stand-in for a row, so clash checks see the same repeats the import will create. */
function rowTask(r: Resolved, opts: { loop: boolean; repeatsOn: boolean; cycleDays: number }): Task {
  const t: Task = {
    id: r.id, title: r.title || 'Untitled', priority: 'medium', status: 'active', dueDate: r.date, dueTime: r.time,
    durationMin: r.durationMin, reminders: [], history: [], createdAt: '', planRepeat: r.repeat,
  }
  const plan: Plan = { id: '', name: '', startDate: '', loop: opts.loop, cycleDays: opts.cycleDays, repeatsOn: opts.repeatsOn, paused: false, createdAt: '' }
  t.recurrence = planRecurrence(plan, t)
  return t
}

function rowBlocks(rs: Resolved[], opts: { loop: boolean; repeatsOn: boolean; cycleDays: number }, from: string, to: string, dflt: number) {
  const map = new Map<string, Block[]>()
  for (const r of rs) if (r.ok && r.date && r.time) map.set(r.id, taskBlocks(rowTask(r, opts), from, to, dflt))
  return map
}

/* ---------- Import with editable preview ---------- */

export function ImportPlan({ onClose }: { onClose: () => void }) {
  const { state, update, toast, go } = useApp()
  const ref = today()
  const [rows, setRowsRaw] = useState<EditRow[]>([])
  const [past, setPast] = useState<EditRow[][]>([])
  const [future, setFuture] = useState<EditRow[][]>([])
  const [loaded, setLoaded] = useState(false)
  const [name, setName] = useState('')
  const [o, setO] = useState<ImportOptions>(() => ({ ...defaultOptions(ref), defaultDuration: state.settings.defaultDurationMin ?? 60 }))
  const [loop, setLoop] = useState(false)
  const [repeatsOn, setRepeatsOn] = useState(true)
  const [cycle, setCycle] = useState<number | null>(null)
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [paste, setPaste] = useState('')
  const [err, setErr] = useState('')
  const [note, setNote] = useState('')
  const [bulkCol, setBulkCol] = useState<Col>('time')
  const [bulkVal, setBulkVal] = useState('')
  const [shiftD, setShiftD] = useState('1')
  const [shiftH, setShiftH] = useState('0')
  const [frCol, setFrCol] = useState<Col | 'all'>('all')
  const [find, setFind] = useState('')
  const [repl, setRepl] = useState('')
  const [askClash, setAskClash] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const setRows = (next: EditRow[] | ((r: EditRow[]) => EditRow[]), record = true) => {
    setRowsRaw((cur) => {
      const n = typeof next === 'function' ? next(cur) : next
      if (record && n !== cur) { setPast((p) => [...p.slice(-80), cur]); setFuture([]) }
      return n
    })
  }
  const undo = () => { if (!past.length) return; setFuture((f) => [rows, ...f]); setRowsRaw(past.at(-1)!); setPast((p) => p.slice(0, -1)) }
  const redo = () => { if (!future.length) return; setPast((p) => [...p, rows]); setRowsRaw(future[0]); setFuture((f) => f.slice(1)) }

  const accept = ({ rows: rs, mapped, headers }: ReturnType<typeof tableToRows>, fname?: string) => {
    if (!rs.length) { setErr('No rows found. The first row should be the column names, e.g. title, day, time.'); return }
    setErr('')
    setRowsRaw(rs); setPast([]); setFuture([]); setSel(new Set()); setLoaded(true)
    if (fname && !name) setName(fname.replace(/\.(csv|xlsx|xlsm|txt)$/i, '').replace(/[_-]+/g, ' '))
    const unknown = headers.filter((h, i) => h && !mapped[i])
    setNote(`Read ${rs.length} rows${fname ? ` from ${fname}` : ''}.${unknown.length ? ` Columns added to notes: ${unknown.join(', ')}.` : ''}`)
    setO((x) => ({ ...x, deadlineMode: mapped.includes('deadline') ? 'column' : 'off' }))
  }
  const load = (table: string[][]) => accept(tableToRows(table))
  const onFile = async (f?: File | null) => {
    if (!f) return
    try { accept(await readFileToRows(f), f.name) } catch (e) { setErr((e as Error).message || 'Could not read that file.') }
  }

  const resolved = useMemo(() => rows.map((r) => resolveRow(r, o)), [rows, o])
  const byId = useMemo(() => new Map(resolved.map((r) => [r.id, r])), [resolved])
  const live = resolved.filter((r) => !rows.find((x) => x.id === r.id)?.skip)
  const cycleDays = cycle ?? planCycleDays(live.filter((r) => r.date).map((r) => r.date!))
  const sw = { loop, repeatsOn, cycleDays }
  const dflt = state.settings.defaultDurationMin ?? 60

  // Clashes: each row against your current schedule and the other rows.
  const clashes = useMemo(() => {
    const dates = live.filter((r) => r.date).map((r) => r.date!).sort()
    const out = new Map<string, Clash[]>()
    if (!dates.length) return out
    const from = dates[0] < ref ? dates[0] : ref
    const to = addDays(dates.at(-1)!, HORIZON_DAYS)
    const existing = stateBlocks(state, from, to)
    const mine = rowBlocks(live, sw, from, to, dflt)
    const allRows = [...mine.values()].flat()
    for (const [id, bs] of mine) {
      const c = findClashes(bs, [...existing, ...allRows.filter((b) => b.taskId !== id)])
      if (c.length) out.set(id, c)
    }
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live.map((r) => `${r.id}${r.date}${r.time}${r.durationMin}${r.repeat}${r.ok}`).join('|'), loop, repeatsOn, cycleDays, state.tasks])

  const bad = live.filter((r) => !r.ok)
  const good = live.filter((r) => r.ok)
  const cats = [...new Set(rows.map((r) => r.category.trim()).filter(Boolean))]
  const allSel = rows.length > 0 && rows.every((r) => sel.has(r.id))
  const target = sel.size ? sel : new Set(rows.map((r) => r.id))

  const edit = (id: string, c: Col, v: string) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, [c]: v } : r)))
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const move = (dir: -1 | 1) => setRows((rs) => {
    const out = [...rs]
    const idx = out.map((r, i) => (sel.has(r.id) ? i : -1)).filter((i) => i >= 0)
    if (dir === 1) idx.reverse()
    for (const i of idx) { const j = i + dir; if (j < 0 || j >= out.length || sel.has(out[j].id)) continue; [out[i], out[j]] = [out[j], out[i]] }
    return out
  })

  const doImport = (moveClashing: boolean) => {
    const { plan, tasks, newCats } = buildPlan(name, good, o, state.categories, sw, ref)
    if (moveClashing) {
      // place clashing items one by one in the next free slot, counting items already placed
      const from = ref
      const to = addDays(tasks.map((t) => t.dueDate!).sort().at(-1) ?? ref, HORIZON_DAYS)
      const placed: Block[] = []
      const ids = new Set([...clashes.keys()])
      const order = good.map((r) => r.id)
      tasks.forEach((t, i) => {
        if (t.dueTime && ids.has(order[i])) {
          const slot = nextFreeSlot(state, t, ref, placed)
          if (slot) { t.dueDate = slot.date; t.dueTime = slot.time }
        }
        placed.push(...taskBlocks(t, from, to, dflt))
      })
    }
    update((d) => {
      d.plans = [...(d.plans ?? []), plan]
      d.categories.push(...newCats)
      d.tasks.unshift(...tasks)
    })
    toast(`Plan “${plan.name}” added with ${tasks.length} items`)
    onClose()
    go('tasks', 'plans')
  }

  const tryImport = () => {
    if (bad.length || !good.length) return
    const clashingLive = good.filter((r) => clashes.has(r.id))
    if (clashingLive.length) setAskClash(true)
    else doImport(false)
  }

  if (!loaded) {
    return (
      <Modal title="Import a schedule" onClose={onClose} wide>
        <p className="muted">Bring a plan from a CSV or Excel file, for example a DSA prep schedule from ChatGPT or Claude. You can check and change everything before anything is saved.</p>
        <label className="drop" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); onFile(e.dataTransfer.files[0]) }}>
          <input ref={fileRef} type="file" accept=".csv,.xlsx,.xlsm,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(e) => onFile(e.target.files?.[0])} hidden />
          <LineIcon name="file" size={28} /><b>Choose a CSV or Excel (.xlsx) file</b>
          <span className="muted">or drop it here</span>
        </label>
        {err && <p className="neg">{err}</p>}
        <div className="grid2">
          <button className="btn ghost" onClick={async () => toast((await copy(AI_PROMPT)) ? 'Prompt copied. Paste it into ChatGPT or Claude.' : 'Could not copy. Select the text below instead.')}><IconText name="copy">Copy prompt for ChatGPT / Claude</IconText></button>
          <button className="btn ghost" onClick={() => download('remember-plan-template.csv', TEMPLATE_CSV)}><IconText name="download">Download template CSV</IconText></button>
        </div>
        <details className="prompt-box"><summary>See the prompt</summary><pre>{AI_PROMPT}</pre></details>
        <Field label="Or paste CSV text" hint="Paste what the AI replied, including the header row.">
          <textarea rows={5} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={'title,day,time,duration_min,deadline,repeat,category,notes\nArrays,1,07:00,90,23:00,none,DSA,'} />
        </Field>
        <div className="row-btns">
          <button className="btn primary" disabled={!paste.trim()} onClick={() => load(parseCSV(paste.replace(/^```[a-z]*\n?|```\s*$/gim, '')))}>Preview pasted rows</button>
          <button className="btn ghost" onClick={() => load(parseCSV(TEMPLATE_CSV))}>Try the sample DSA plan</button>
          <button className="btn ghost" onClick={() => { setRowsRaw([blankRow({ day: '1' })]); setLoaded(true) }}>Start blank</button>
        </div>
      </Modal>
    )
  }

  return (
    <Modal title="Check and edit before importing" onClose={onClose} wide
      footer={<>
        <button className="btn ghost" onClick={() => { setLoaded(false); setRowsRaw([]) }}><IconText name="back">Back</IconText></button>
        <span className="spacer" />
        <span className="foot-sum">
          {good.length} ready{bad.length ? <b className="neg"> · {bad.length} need fixing</b> : ''}{clashes.size ? <b className="warn-text"> · {[...clashes.keys()].filter((id) => byId.get(id)?.ok).length} clash</b> : ''}
        </span>
        <button className="btn primary" disabled={!!bad.length || !good.length} onClick={tryImport} title={bad.length ? 'Fix or skip the red rows first' : ''}>Import {good.length} items</button>
      </>}>
      {note && <p className="muted small">{note}</p>}
      <div className="plan-settings">
        <Field label="Plan name"><input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. DSA placement prep" /></Field>
        <Field label="Start date" hint="Day 1 falls on this date"><DateInput value={o.startDate} onChange={(v) => v && setO({ ...o, startDate: v })} /></Field>
        <Field label="Default time" hint="For rows with no time. Empty = any time"><TimeInput optional value={o.defaultTime || undefined} onChange={(v) => setO({ ...o, defaultTime: v ?? '' })} /></Field>
        <Field label="Default length"><DurationInput value={o.defaultDuration} onChange={(v) => setO({ ...o, defaultDuration: v ?? 60 })} start={o.defaultTime || undefined} /></Field>
        <Field label="Deadlines">
          <Select value={o.deadlineMode} onChange={(e) => setO({ ...o, deadlineMode: e.target.value as ImportOptions['deadlineMode'] })}>
            <option value="off">Off, no deadlines</option>
            <option value="column">Only rows that give one</option>
            <option value="default">Every row (default below if empty)</option>
          </Select>
        </Field>
        {o.deadlineMode === 'default' && (
          <Field label="Default deadline" hint="Days after the task day, and time">
            <span className="inline2">
              <NumberInput label="Days after" min={0} max={60} unit="days" value={o.deadlineDays} onChange={(v) => setO({ ...o, deadlineDays: v ?? 0 })} />
              <TimeInput label="Deadline time" value={o.deadlineTime || undefined} onChange={(v) => v && setO({ ...o, deadlineTime: v })} />
            </span>
          </Field>
        )}
      </div>
      <div className="plan-switches">
        <label className="check"><input type="checkbox" checked={repeatsOn} onChange={(e) => setRepeatsOn(e.target.checked)} /> Use row repeats (daily, weekly…)</label>
        <label className="check"><input type="checkbox" checked={loop} onChange={(e) => setLoop(e.target.checked)} /> Loop the whole plan when it ends</label>
        {loop && <label className="check">restart every <NumberInput label="Restart every how many days" min={1} max={366} value={cycleDays} onChange={(v) => setCycle(v ?? 7)} /> days</label>}
      </div>

      <details className="bulk" open={typeof window !== 'undefined' && window.innerWidth >= 700}>
        <summary className="bulk-sum">Bulk edit tools <span className="muted small">select, set, shift, find, rows, undo</span></summary>
        <div className="bulk-group">
          <b>Select</b>
          <button className="btn ghost sm" onClick={() => setSel(allSel ? new Set() : new Set(rows.map((r) => r.id)))}>{allSel ? 'None' : 'All'}</button>
          {cats.length > 0 && (
            <Select className="sm-select" value="" onChange={(e) => setSel(new Set(rows.filter((r) => r.category.trim() === e.target.value).map((r) => r.id)))}>
              <option value="">By category…</option>
              {cats.map((c) => <option key={c}>{c}</option>)}
            </Select>
          )}
          <span className="muted small">{sel.size ? `${sel.size} selected` : 'Actions apply to all rows'}</span>
        </div>
        <div className="bulk-group">
          <b>Set</b>
          <Select className="sm-select" value={bulkCol} onChange={(e) => setBulkCol(e.target.value as Col)}>{COLS.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</Select>
          <input className="sm-input" value={bulkVal} onChange={(e) => setBulkVal(e.target.value)} placeholder={COLS.find((c) => c.key === bulkCol)?.hint ?? 'value'} />
          <button className="btn ghost sm" onClick={() => setRows((rs) => rs.map((r) => (target.has(r.id) ? { ...r, [bulkCol]: bulkVal } : r)))}>Apply</button>
        </div>
        <div className="bulk-group">
          <b>Shift</b>
          <NumberInput label="Days" min={-365} max={365} unit="days" value={Number(shiftD) || 0} onChange={(v) => setShiftD(String(v ?? 0))} />
          <NumberInput label="Hours" min={-48} max={48} step={0.5} unit="hours" value={Number(shiftH) || 0} onChange={(v) => setShiftH(String(v ?? 0))} />
          <button className="btn ghost sm" onClick={() => setRows((rs) => shiftRows(rs, target, Number(shiftD) || 0, Number(shiftH) || 0, o))}>Shift</button>
        </div>
        <div className="bulk-group">
          <b>Find</b>
          <Select className="sm-select" value={frCol} onChange={(e) => setFrCol(e.target.value as Col | 'all')}><option value="all">All columns</option>{COLS.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</Select>
          <input className="sm-input" value={find} onChange={(e) => setFind(e.target.value)} placeholder="find" />
          <input className="sm-input" value={repl} onChange={(e) => setRepl(e.target.value)} placeholder="replace with" />
          <button className="btn ghost sm" disabled={!find} onClick={() => { const r = findReplace(rows, frCol, find, repl, sel); setRows(r.rows); toast(`${r.count} replaced`) }}>Replace</button>
        </div>
        <div className="bulk-group">
          <button className="btn ghost sm" onClick={() => setRows((rs) => [...rs, blankRow({ day: String(rs.length + 1) })])}>+ Row</button>
          <button className="btn ghost sm" disabled={!sel.size} onClick={() => setRows((rs) => rs.flatMap((r) => (sel.has(r.id) ? [r, { ...r, id: crypto.randomUUID?.() ?? String(Math.random()) }] : [r])))}>Duplicate</button>
          <button className="btn ghost sm" disabled={!sel.size} onClick={() => move(-1)} aria-label="Move up"><LineIcon name="up" size={18} /></button>
          <button className="btn ghost sm" disabled={!sel.size} onClick={() => move(1)} aria-label="Move down"><LineIcon name="down" size={18} /></button>
          <button className="btn ghost sm" disabled={!sel.size} onClick={() => setRows((rs) => rs.map((r) => (sel.has(r.id) ? { ...r, skip: !r.skip } : r)))}>Skip / unskip</button>
          <button className="btn ghost sm danger" disabled={!sel.size} onClick={() => { setRows((rs) => rs.filter((r) => !sel.has(r.id))); setSel(new Set()) }}>Delete</button>
          {bad.length > 0 && <button className="btn ghost sm" onClick={() => setRows((rs) => rs.map((r) => (byId.get(r.id)?.ok ? r : { ...r, skip: true })))}>Skip {bad.length} invalid</button>}
          <span className="spacer" />
          <button className="btn ghost sm" disabled={!past.length} onClick={undo}><IconText name="undo" size={16}>Undo</IconText></button>
          <button className="btn ghost sm" disabled={!future.length} onClick={redo}><IconText name="redo" size={16}>Redo</IconText></button>
        </div>
      </details>

      <div className="grid-wrap">
        <table className="sheet-grid-table">
          <thead>
            <tr>
              <th className="g-check"><input type="checkbox" checked={allSel} onChange={() => setSel(allSel ? new Set() : new Set(rows.map((r) => r.id)))} aria-label="Select all" /></th>
              <th className="g-n">#</th>
              {COLS.map((c) => <th key={c.key} style={{ width: c.width }} title={c.hint}>{c.label}</th>)}
              <th style={{ width: '300px' }}>Check</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const res = byId.get(r.id)!
              const cl = !r.skip && res.ok ? clashes.get(r.id) : undefined
              const cls = r.skip ? 'g-skip' : !res.ok ? 'g-bad' : cl ? 'g-clash' : ''
              return (
                <tr key={r.id} className={cls}>
                  <td className="g-check"><input type="checkbox" checked={sel.has(r.id)} onChange={() => toggle(r.id)} aria-label={`Select row ${i + 1}`} /></td>
                  <td className="g-n">{i + 1}</td>
                  {COLS.map((c) => (
                    <td key={c.key} className={res.errors[c.key] && !r.skip ? 'g-err' : ''} title={res.errors[c.key]}>
                      {c.key === 'repeat' ? (
                        <Select value={r.repeat} onChange={(e) => edit(r.id, 'repeat', e.target.value)}>
                          {!['', 'none', 'daily', 'weekly', 'weekdays', 'weekends'].includes(r.repeat) && <option value={r.repeat}>{r.repeat}</option>}
                          <option value="">none</option><option value="daily">daily</option><option value="weekly">weekly</option><option value="weekdays">weekdays</option><option value="weekends">weekends</option>
                        </Select>
                      ) : (
                        <input value={r[c.key]} onChange={(e) => edit(r.id, c.key, e.target.value)} placeholder={c.key === 'date' && res.date && !r.date ? res.date : c.key === 'time' && o.defaultTime ? o.defaultTime : ''} />
                      )}
                    </td>
                  ))}
                  <td className="g-status">
                    {r.skip ? <span className="muted">Skipped</span>
                      : !res.ok ? <span className="neg icon-text"><LineIcon name="close" size={14} />{Object.values(res.errors)[0]}</span>
                        : cl ? <span className="warn-text icon-text"><LineIcon name="warn" size={14} />Clashes with {describeClash(cl[0])}{cl.length > 1 ? ` +${cl.length - 1} more` : ''}</span>
                          : <span className="ok-text icon-text"><LineIcon name="check" size={14} />{nice(res.date)}{res.time ? ` ${res.time}` : ''}{res.deadline ? ` · by ${niceStamp(res.deadline)}` : ''}</span>}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {!rows.length && <p className="muted">No rows. Use + Row to add one.</p>}

      {askClash && (
        <ClashDialog
          count={good.filter((r) => clashes.has(r.id)).length}
          sample={describeClash([...clashes.values()][0][0])}
          onKeep={() => { setAskClash(false); doImport(false) }}
          onMove={() => { setAskClash(false); doImport(true) }}
          onCancel={() => setAskClash(false)}
        />
      )}
    </Modal>
  )
}

export function ClashDialog({ count, sample, onKeep, onMove, onCancel, single }: { count: number; sample: string; onKeep: () => void; onMove: () => void; onCancel: () => void; single?: boolean }) {
  return createPortal(
    <div className="backdrop clash-back" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div className="clash-box" role="alertdialog" aria-label="Schedule clash">
        <h3 className="icon-text"><LineIcon name="warn" size={20} />{single ? 'This clashes with your schedule' : `${count} item${count > 1 ? 's' : ''} clash with your schedule`}</h3>
        <p>Overlaps {sample}.</p>
        <div className="clash-actions">
          <button className="btn ghost" onClick={onKeep}>Keep both</button>
          <button className="btn primary" onClick={onMove}>Move to next free slot</button>
          <button className="btn ghost" onClick={onCancel}>Cancel</button>
        </div>
      </div>
    </div>,
    document.body,
  )
}

/* ---------- Plans list ---------- */

function PlanCard({ plan, i }: { plan: Plan; i: number }) {
  const { state, update, toast } = useApp()
  const [shift, setShift] = useState('1')
  const ref = today()
  const tasks = state.tasks.filter((t) => t.planId === plan.id)
  const p = planProgress(plan.id, state.tasks, ref)
  const dates = tasks.map((t) => t.dueDate).filter(Boolean).sort() as string[]
  const setPlan = (patch: Partial<Plan>) => update((d) => {
    const x = d.plans.find((y) => y.id === plan.id)!
    Object.assign(x, patch)
    d.tasks = applyPlanSwitches(x, d.tasks, ref)
  })
  return (
    <li className={`card plan-card enter ${plan.paused ? 'paused' : ''}`} style={stagger(i)}>
      <div className="plan-head">
        <div>
          <h3><LineIcon name="plan" size={20} />{plan.name} {plan.paused && <span className="pill pill-none">Paused</span>}</h3>
          <span className="muted small">{dates.length ? `${nice(dates[0])} – ${nice(dates.at(-1))}` : 'No dated items'} · {tasks.length} items{plan.loop ? ` · loops every ${plan.cycleDays} days` : ''}</span>
        </div>
        <b className="plan-pct">{p.total ? Math.round((p.done / p.total) * 100) : 0}%</b>
      </div>
      <Progress pct={p.total ? p.done / p.total : 0} tone={p.overdue ? 'warn' : 'ok'} />
      <span className="small">{p.done} of {p.total} done{p.overdue ? <b className="neg"> · {p.overdue} overdue</b> : ''}</span>
      <div className="plan-switches">
        <label className="check"><input type="checkbox" checked={plan.repeatsOn} onChange={(e) => { setPlan({ repeatsOn: e.target.checked }); toast(e.target.checked ? 'Row repeats on' : 'Row repeats off') }} /> Row repeats</label>
        <label className="check"><input type="checkbox" checked={plan.loop} onChange={(e) => { setPlan({ loop: e.target.checked }); toast(e.target.checked ? 'Plan will loop' : 'Loop off') }} /> Loop plan</label>
        {plan.loop && <label className="check">every <NumberInput label="Loop every how many days" min={1} max={366} value={plan.cycleDays} onChange={(v) => setPlan({ cycleDays: v ?? 7 })} /> days</label>}
      </div>
      <div className="row-btns">
        <button className="btn ghost sm" onClick={() => { setPlan({ paused: !plan.paused }); toast(plan.paused ? 'Plan resumed' : 'Plan paused. Its reminders are hidden.') }}>{plan.paused ? <IconText name="play" size={16}>Resume</IconText> : <IconText name="pause" size={16}>Pause</IconText>}</button>
        <span className="shift-inline">
          <NumberInput label="Days to shift" min={-365} max={365} unit="days" value={Number(shift) || 0} onChange={(v) => setShift(String(v ?? 0))} />
          <button className="btn ghost sm" onClick={() => { const n = Number(shift) || 0; if (!n) return; update((d) => { d.tasks = shiftPlan(plan.id, d.tasks, n) }); toast(`Open items moved ${n > 0 ? 'later' : 'earlier'} by ${Math.abs(n)} day${Math.abs(n) > 1 ? 's' : ''}`) }}>Shift days</button>
        </span>
        <button className="btn ghost sm" onClick={() => download(`${plan.name.replace(/[^\w-]+/g, '_')}.csv`, exportPlanCSV(plan, state.tasks, state.categories))}><IconText name="download" size={16}>Export CSV</IconText></button>
        <button className="btn ghost sm danger" onClick={async () => {
          if (!(await ask({ title: `Delete the plan “${plan.name}”?`, body: `Its ${tasks.length} items are deleted too. You can undo this right after.`, ok: 'Delete plan', danger: true }))) return
          const snapshot: State = structuredClone(state)
          update((d) => { d.plans = d.plans.filter((x) => x.id !== plan.id); d.tasks = d.tasks.filter((t) => t.planId !== plan.id) })
          toast('Plan deleted', () => update((d) => { d.plans = snapshot.plans; d.tasks = snapshot.tasks }))
        }}>Delete plan</button>
      </div>
    </li>
  )
}

export function PlansSection({ onImport }: { onImport: () => void }) {
  const { state } = useApp()
  const plans = state.plans ?? []
  return (
    <section>
      <div className="toolbar">
        <p className="muted small" style={{ margin: 0 }}>Plans are schedules you import from CSV or Excel. Their items show up in Tasks and Home, and missed ones stay overdue until you do them.</p>
        <span className="spacer" />
        <button className="btn primary sm" onClick={onImport}><IconText name="scroll" size={16}>Import schedule</IconText></button>
      </div>
      {plans.length === 0 ? (
        <Empty title="No plans yet"><p>Ask ChatGPT or Claude for a schedule as CSV, then import it here. Tap Import schedule to get the exact prompt.</p></Empty>
      ) : <ul className="list plan-list">{plans.map((p, i) => <PlanCard key={p.id} plan={p} i={i} />)}</ul>}
    </section>
  )
}
