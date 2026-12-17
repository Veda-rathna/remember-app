// Money: bills and autopay, the monthly spending report, and savings goals.
import { useMemo, useState } from 'react'
import { nice, relative, today } from '../lib/dates'
import { completeTask, renewSub, uid } from '../lib/engine'
import { bills, goalInfo, monthReport, reportMonths } from '../lib/bills'
import type { SavingsGoal } from '../lib/types'
import { MoreMenu } from '../popover'
import { AnimatedNumber, CatDot, Empty, Field, LineIcon, Modal, Ring, money, num, stagger, useApp, ask } from '../ui'
import { AmountInput, DateInput, Select } from '../inputs'
import './MoneyMore.css'
import { ExcelModal } from './ExportModals'

/* ---------- Bills and autopay ---------- */

export function BillsView({ onEditSub }: { onEditSub: (id: string) => void }) {
  const { state, update, toast, go } = useApp()
  const cur = state.settings.currency
  const ref = today()
  const list = useMemo(() => bills(state), [state])
  const monthly = list.reduce((n, b) => n + b.monthly, 0)
  const auto = list.filter((b) => b.autopay)
  const week = list.filter((b) => b.next && b.next >= ref && b.next <= nextWeek(ref))
  const toggle = (kind: 'sub' | 'task', id: string, on: boolean) => update((d) => {
    const x = kind === 'sub' ? d.subscriptions.find((s) => s.id === id) : d.tasks.find((t) => t.id === id)
    if (x) x.autopay = on
  })
  const paid = (kind: 'sub' | 'task', id: string) => {
    update((d) => {
      if (kind === 'sub') { const i = d.subscriptions.findIndex((s) => s.id === id); d.subscriptions[i] = renewSub(d.subscriptions[i], ref) }
      else { const i = d.tasks.findIndex((t) => t.id === id); d.tasks[i] = completeTask(d.tasks[i], ref, { cost: d.tasks[i].amount }) }
    })
    toast('Payment recorded')
  }
  return (
    <>
      <div className="cards">
        <div className="card stat enter" style={stagger(0)}><span className="stat-label">Bills per month</span><span className="stat-n"><AnimatedNumber value={Math.round(monthly)} format={(n) => money(n, cur)} /></span></div>
        <div className="card stat enter" style={stagger(1)}><span className="stat-label">On autopay</span><span className="stat-n">{auto.length}<small> / {list.length}</small></span><small className="muted">{money(Math.round(auto.reduce((n, b) => n + b.monthly, 0)), cur)} a month</small></div>
        <div className="card stat enter" style={stagger(2)}><span className="stat-label">Due in 7 days</span><span className="stat-n"><AnimatedNumber value={week.reduce((n, b) => n + b.amount, 0)} format={(n) => money(n, cur)} /></span><small className="muted">{week.length} bill{week.length === 1 ? '' : 's'}</small></div>
        <div className="card stat enter" style={stagger(3)}><span className="stat-label">Pay yourself</span><span className="stat-n">{list.length - auto.length}</span><small className="muted">need you to pay</small></div>
      </div>
      <p className="hint">Turn on Autopay for bills your bank or card pays automatically: they are recorded as paid on their date and you only get a heads-up. Add a bill as a task with an amount (e.g. "EB bill", ₹1,200, every 2 months), or as a subscription.</p>
      {list.length === 0 ? <Empty place="money-bills" action={{ onClick: () => window.dispatchEvent(new CustomEvent('remember:add', { detail: 'sub' })) }} /> : (
        <ul className="list">
          {list.map((b, k) => {
            const late = !!b.next && b.next < ref
            return (
              <li key={b.kind + b.id} className={`row bill-row ${late ? 'row-overdue' : ''} enter`} style={stagger(k)}>
                <span className="row-icon" aria-hidden><LineIcon name={b.autopay ? 'card' : b.kind === 'sub' ? 'repeat' : 'receipt'} size={20} /></span>
                <button className="row-main linklike" onClick={() => (b.kind === 'sub' ? onEditSub(b.id) : go('tasks', b.id))}>
                  <span className="row-title">{b.name} <span className="muted">{money(b.amount, cur)}</span></span>
                  <span className="row-sub"><CatDot id={b.categoryId} sep />{state.categories.some((c) => c.id === b.categoryId) ? b.cycle : b.cycle[0].toUpperCase() + b.cycle.slice(1)}{b.next ? ` · ${late ? 'was due' : 'next'} ${nice(b.next)} (${relative(b.next, ref)})` : ''}</span>
                </button>
                <label className="switch" title="Paid automatically by bank or card">
                  <input type="checkbox" checked={b.autopay} onChange={(e) => { toggle(b.kind, b.id, e.target.checked); toast(e.target.checked ? `${b.name} set to autopay` : `${b.name}: you pay it yourself`) }} />
                  <span>Autopay</span>
                </label>
                <span className="row-actions">{!b.autopay && b.next && b.next <= nextWeek(ref) && <button className="btn primary sm" onClick={() => paid(b.kind, b.id)}>Paid</button>}</span>
              </li>
            )
          })}
        </ul>
      )}
    </>
  )
}
const nextWeek = (ref: string) => { const d = new Date(ref + 'T12:00'); d.setDate(d.getDate() + 7); return today(d) }

/* ---------- Monthly report ---------- */

const SOURCE: Record<string, string> = { manual: 'Everyday spending', subscription: 'Subscriptions', task: 'Bills and tasks', service: 'Servicing', group: 'Your share in groups' }

export function ReportView() {
  const { state } = useApp()
  const cur = state.settings.currency
  const months = useMemo(() => reportMonths(state), [state])
  const [m, setM] = useState(months[0])
  const r = useMemo(() => monthReport(state, m), [state, m])
  const i = months.indexOf(m)
  const fm = (n: number) => money(Math.round(n), cur)
  const pct = (a: number, b: number) => (b ? Math.round(((a - b) / b) * 100) : 0)
  const maxDay = Math.max(1, ...r.daily)
  const maxCat = Math.max(1, ...r.byCat.map((c) => Math.max(c.amount, c.prev)))
  const [exp, setExp] = useState(false)
  const label = new Date(m + '-15').toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })
  return (
    <>
      <div className="period">
        <span className="period-nav">
          <button className="btn ghost sm" aria-label="Older month" disabled={i >= months.length - 1} onClick={() => setM(months[i + 1])}><LineIcon name="chevLeft" size={18} /></button>
          <b>{label}</b>
          <button className="btn ghost sm" aria-label="Newer month" disabled={i <= 0} onClick={() => setM(months[i - 1])}><LineIcon name="chevRight" size={18} /></button>
        </span>
        <button className="btn ghost sm" onClick={() => setExp(true)}><LineIcon name="download" size={18} /> Export</button>
      </div>
      {exp && <ExcelModal initial="month" onClose={() => setExp(false)} />}
      <div className="cards">
        <div className="card stat tint-ok enter" style={stagger(0)}><span className="stat-label">Income</span><span className="stat-n">{fm(r.income)}</span></div>
        <div className="card stat tint-bad enter" style={stagger(1)}><span className="stat-label">Spent</span><span className="stat-n">{fm(r.spent)}</span>
          <small className={r.spent <= r.prevSpent ? 'up' : 'down'}>{r.prevSpent ? `${pct(r.spent, r.prevSpent) > 0 ? '+' : ''}${pct(r.spent, r.prevSpent)}% vs last month` : 'No data last month'}</small></div>
        <div className="card stat tint-brand enter" style={stagger(2)}><span className="stat-label">{r.saved >= 0 ? 'Saved' : 'Overspent'}</span><span className={`stat-n ${r.saved < 0 ? 'neg' : ''}`}>{fm(Math.abs(r.saved))}</span><small className="muted">{Math.round(r.rate * 100)}% of income</small></div>
        <div className="card stat enter" style={stagger(3)}><span className="stat-label">3-month average</span><span className="stat-n">{fm(r.avg3)}</span><small className={r.spent <= r.avg3 ? 'up' : 'down'}>{r.avg3 ? `${r.spent <= r.avg3 ? 'Below' : 'Above'} average` : ''}</small></div>
      </div>
      <div className="card enter" style={stagger(4)}>
        <h3 className="sub-title">Spending by day</h3>
        {r.daily.every((v) => !v) ? <p className="muted small">No spending recorded this month.</p> : <><div className="daybars" role="img" aria-label="Spending by day">
          {r.daily.map((v, d) => <span key={d} title={`${d + 1}: ${fm(v)}`} style={{ height: `${Math.max(v ? 4 : 1, (v / maxDay) * 100)}%` }} className={v ? '' : 'zero'} />)}
        </div>
        <div className="daybar-axis"><span>1</span><span>{Math.ceil(r.daily.length / 2)}</span><span>{r.daily.length}</span></div></>}
      </div>
      <div className="two-col">
        <div className="card enter" style={stagger(5)}>
          <h3 className="sub-title">By category <small className="muted">vs last month</small></h3>
          {r.byCat.length === 0 ? <p className="muted small">No spending recorded this month.</p> : <div className="bars">{r.byCat.map((c) => (
            <div key={c.id} className="bar-row">
              <span className="bar-label"><span className="dot" style={{ background: c.color }} />{c.name}</span>
              <span className="bar-track pair"><span style={{ width: `${(c.amount / maxCat) * 100}%`, background: c.color }} /><span className="prev" style={{ width: `${(c.prev / maxCat) * 100}%` }} /></span>
              <span className="bar-val">{fm(c.amount)}<small className={c.amount <= c.prev ? 'up' : 'down'}>{c.prev ? ` ${pct(c.amount, c.prev) > 0 ? '+' : ''}${pct(c.amount, c.prev)}%` : ' new'}</small></span>
            </div>
          ))}</div>}
        </div>
        <div className="card enter" style={stagger(6)}>
          <h3 className="sub-title">By type</h3>
          {r.spent === 0 ? <p className="muted small">Nothing spent this month.</p> : <><ul className="mini-list">{Object.entries(r.bySource).filter(([, v]) => v).sort((a, b) => b[1] - a[1]).map(([k, v]) => <li key={k}><b>{SOURCE[k]}</b><span>{fm(v)}</span><span className="muted">{r.spent ? Math.round((v / r.spent) * 100) : 0}%</span></li>)}</ul>
          <h3 className="sub-title">Biggest expenses</h3>
          <ul className="mini-list">{r.top.map((e, k) => <li key={k}><span>{nice(e.date)}</span><b>{e.label}</b><span>{fm(e.amount)}</span></li>)}</ul></>}
        </div>
      </div>
    </>
  )
}

/* ---------- Savings goals ---------- */

const GOAL_COLORS = ['#6fd6ff', '#6be3b0', '#ffc15e', '#b69cff', '#ff8fa3']

function GoalForm({ goal, onClose }: { goal?: SavingsGoal; onClose: () => void }) {
  const { state, update, toast } = useApp()
  const [g, setG] = useState<SavingsGoal>(goal ?? { id: uid(), name: '', target: 0, color: GOAL_COLORS[(state.savingsGoals?.length ?? 0) % GOAL_COLORS.length], deposits: [], createdAt: today() })
  const [start, setStart] = useState('')
  const set = (p: Partial<SavingsGoal>) => setG((x) => ({ ...x, ...p }))
  const ok = g.name.trim() && g.target > 0
  return (
    <Modal title={goal ? 'Edit goal' : 'New savings goal'} onClose={onClose}
      footer={<>
        {goal && <button className="btn danger ghost" onClick={async () => { if (await ask({ title: 'Delete this goal?', ok: 'Delete', danger: true })) { update((d) => { d.savingsGoals = d.savingsGoals.filter((x) => x.id !== g.id) }); onClose() } }}>Delete</button>}
        <span className="spacer" /><button className="btn ghost" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={!ok} onClick={() => {
          const out = { ...g, name: g.name.trim(), deposits: !goal && num(start) ? [{ id: uid(), date: today(), amount: num(start)! }] : g.deposits }
          update((d) => { const i = d.savingsGoals.findIndex((x) => x.id === g.id); if (i >= 0) d.savingsGoals[i] = out; else d.savingsGoals.push(out) })
          toast('Goal saved'); onClose()
        }}>Save</button></>}>
      <Field label="Saving for"><input value={g.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Japan trip 2027, emergency fund, new bike" autoFocus={!goal} /></Field>
      <div className="grid2">
        <Field label="Target"><AmountInput currency={state.settings.currency} value={g.target || undefined} onChange={(v) => set({ target: v ?? 0 })} /></Field>
        <Field label="By (optional)"><DateInput optional value={g.targetDate} onChange={(v) => set({ targetDate: v })} /></Field>
        {(state.accounts ?? []).some((x) => !x.archived && !x.liability) && <Field label="Kept in account" hint="So it is not counted twice in net worth"><Select value={g.accountId ?? ''} onChange={(e) => set({ accountId: e.target.value || undefined })}><option value="">Not in an account</option>{state.accounts.filter((x) => !x.archived && !x.liability).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></Field>}
        {!goal && <Field label="Already saved (optional)"><AmountInput currency={state.settings.currency} value={num(start)} onChange={(v) => setStart(v === undefined ? '' : String(v))} /></Field>}
      </div>
      {goal && g.deposits.length > 0 && <>
        <h3 className="sub-title">Money in and out</h3>
        <ul className="owed-history">
          {[...g.deposits].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)).map((p) => (
            <li key={p.id} className="owed-entry static">
              <span className="oe-date">{nice(p.date, true)}</span>
              <span className="oe-what">{p.amount >= 0 ? 'Added' : 'Taken out'}</span>
              <b className={p.amount >= 0 ? 'oe-amt up' : 'oe-amt down'}>{p.amount >= 0 ? '+' : '−'}{money(Math.abs(p.amount), state.settings.currency)}</b>
              <button className="icon-btn xs" aria-label="Remove this entry" title="Remove this entry" onClick={() => set({ deposits: g.deposits.filter((x) => x.id !== p.id) })}><LineIcon name="close" size={14} /></button>
            </li>
          ))}
        </ul>
        <p className="hint">Removed entries are gone once you press Save.</p>
      </>}
    </Modal>
  )
}

function DepositForm({ goal, withdraw, onClose }: { goal: SavingsGoal; withdraw?: boolean; onClose: () => void }) {
  const { state, update, toast } = useApp()
  const [amt, setAmt] = useState('')
  const [date, setDate] = useState(today())
  const v = num(amt)
  const save = () => { if (!v) return; update((d) => { d.savingsGoals.find((x) => x.id === goal.id)!.deposits.unshift({ id: uid(), date, amount: withdraw ? -v : v }) }); toast(withdraw ? 'Withdrawal saved' : `Added to ${goal.name}`); onClose() }
  return (
    <Modal title={`${withdraw ? 'Take out of' : 'Add to'} ${goal.name}`} onClose={onClose}
      footer={<><span className="spacer" /><button className="btn ghost" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={!v} onClick={save}>Save</button></>}>
      <div className="grid2">
        <Field label="Amount"><AmountInput autoFocus currency={state.settings.currency} value={num(amt)} onChange={(v) => setAmt(v === undefined ? '' : String(v))} onEnter={save} /></Field>
        <Field label="Date"><DateInput past value={date} max={today()} onChange={(v) => v && setDate(v)} /></Field>
      </div>
    </Modal>
  )
}

export function GoalsView({ adding, setAdding }: { adding: boolean; setAdding: (v: boolean) => void }) {
  const { state, focus } = useApp()
  const cur = state.settings.currency
  const [edit, setEdit] = useState<SavingsGoal | null>(() => state.savingsGoals?.find((g) => g.id === focus) ?? null)
  const [dep, setDep] = useState<{ g: SavingsGoal; out?: boolean } | null>(null)
  const goals = state.savingsGoals ?? []
  const total = goals.reduce((n, g) => n + goalInfo(g).saved, 0)
  return (
    <>
      {goals.length > 0 && <div className="cards">
        <div className="card stat enter"><span className="stat-label">Saved so far</span><span className="stat-n"><AnimatedNumber value={total} format={(n) => money(n, cur)} /></span></div>
        <div className="card stat enter"><span className="stat-label">Still to save</span><span className="stat-n">{money(goals.reduce((n, g) => n + goalInfo(g).left, 0), cur)}</span></div>
      </div>}
      {goals.length === 0 ? <Empty place="money-savings" action={{ onClick: () => setAdding(true) }} /> : (
        <div className="goal-grid">
          {goals.map((g, k) => {
            const i = goalInfo(g)
            return (
              <div key={g.id} className={`card goal enter ${i.done ? 'done' : ''}`} style={{ ...stagger(k), ['--gc' as string]: g.color }}>
                <button className="goal-head linklike" onClick={() => setEdit(g)}>
                  <Ring pct={i.pct} size={84} stroke={7}><b>{Math.round(i.pct * 100)}%</b></Ring>
                  <span className="goal-text"><b className="goal-name">{g.name}</b>
                    <span className="goal-nums">{money(i.saved, cur)} <span className="muted">of {money(g.target, cur)}</span></span>
                    <small className="muted">{i.done ? 'Reached. Well done.' : g.targetDate ? `${money(Math.ceil(i.perMonth ?? 0), cur)}/month to reach it by ${nice(g.targetDate, true)}` : i.eta ? `At this pace: ${nice(i.eta, true)}` : 'Add money to see when you will get there'}</small>
                    {(state.goals ?? []).some((x) => x.savingsGoalId === g.id) && <small className="muted">Part of {(state.goals ?? []).find((x) => x.savingsGoalId === g.id)!.name}</small>}
                    {i.late && <small className="warn-text">Behind: at this pace you reach it on {nice(i.eta!, true)}</small>}
                  </span>
                </button>
                <div className="toolbar"><button className="btn primary sm" onClick={() => setDep({ g })}><LineIcon name="plus" size={16} /> Add money</button><MoreMenu label={`More for ${g.name}`} items={[{ label: 'Take out', icon: 'minus', onClick: () => setDep({ g, out: true }) }]} /></div>
              </div>
            )
          })}
        </div>
      )}
      {(adding || edit) && <GoalForm goal={edit ?? undefined} onClose={() => { setAdding(false); setEdit(null) }} />}
      {dep && <DepositForm goal={dep.g} withdraw={dep.out} onClose={() => setDep(null)} />}
    </>
  )
}
