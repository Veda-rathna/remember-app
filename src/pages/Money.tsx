import './wp3.css'
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { MoreMenu, Popover } from '../popover'
import { rangeLabel } from './rangeLabel'
import { addDays, addMonths, nice, relative, today, unitLabel, type Unit } from '../lib/dates'
import { anchorDayOf, monthlyEquivalent, renewSub, subDue, subStatus, uid, upcomingObligations } from '../lib/engine'
import { budgetHint, budgetInfo, expectedIncome, incomeIn, monthlyIncome, monthsBack, paceOver, periodRange, receiveIncome, receivedIn, shiftRange, spentIn, suggestBudgets, type Range } from '../lib/finance'
import { BillsView, GoalsView, ReportView } from './MoneyMore'
import { MicButton } from '../MicButton'
import { GroupsView, OwedView } from './MoneyPeople'
import { TradingView } from './Trading'
import { netWorth } from '../lib/networth'
import { goalInfo } from '../lib/bills'
import { peopleTotals, tradeStats } from '../lib/ledger'
import { AmountInput, DateInput, NumberInput, Select } from '../inputs'
import type { Budget, BudgetPeriod, IncomeSource, IncomeType, ManualExpense, ReceivedKind, ReceivedMoney, SubStatus, Subscription } from '../lib/types'
const NetWorthView = lazy(() => import('./NetWorth'))
import { AnimatedNumber, CatDot, CategorySelect, Empty, Field, IconText, LineIcon, type LineName, Modal, OffsetsInput, Pill, Progress, Ring, money, stagger, useApp, usePageAdd, ask } from '../ui'
import { SubNav } from '../subnav'

export function SubscriptionForm({ sub, onClose }: { sub?: Subscription; onClose: () => void }) {
  const { state, update, toast } = useApp()
  const [s, setS] = useState<Subscription>(sub ?? {
    id: uid(), name: '', amount: 0, cycleEvery: 1, cycleUnit: 'month', nextRenewal: addMonths(today(), 1), status: 'active',
    reminders: state.settings.subReminders, payments: [], createdAt: today(), categoryId: 'entertainment',
  })
  const set = (p: Partial<Subscription>) => setS((x) => ({ ...x, ...p }))
  const ok = s.name.trim() && s.amount >= 0 && s.nextRenewal
  return (
    <Modal title={sub ? 'Edit subscription' : 'New subscription'} onClose={onClose}
      footer={<>
        {sub && <button className="btn danger ghost" onClick={async () => { if (await ask({ title: 'Delete this subscription?', body: 'Its payment history is deleted too.', ok: 'Delete', danger: true })) { update((d) => { d.subscriptions = d.subscriptions.filter((x) => x.id !== s.id) }); onClose() } }}>Delete</button>}
        <span className="spacer" /><button className="btn ghost" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={!ok} onClick={() => {
          const out = { ...s, name: s.name.trim(), anchorDay: anchorDayOf(s.nextRenewal) }
          update((d) => { const i = d.subscriptions.findIndex((x) => x.id === s.id); if (i >= 0) d.subscriptions[i] = out; else d.subscriptions.unshift(out) })
          toast('Subscription saved'); onClose()
        }}>Save</button></>}>
      <Field label="Name"><input value={s.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Netflix, gym, broadband" /></Field>
      <div className="grid2">
        <Field label="Amount"><AmountInput currency={state.settings.currency} value={s.amount || undefined} onChange={(v) => set({ amount: v ?? 0 })} /></Field>
        <Field label="Status">
          <Select value={s.status} onChange={(e) => set({ status: e.target.value as SubStatus, cancelledAt: e.target.value === 'cancelled' ? today() : undefined })}>
            <option value="trial">Free trial</option><option value="active">Active</option><option value="paused">Paused</option><option value="cancelled">Cancelled</option>
          </Select>
        </Field>
      </div>
      <div className="repeat-box">
        <span>Billed every</span>
        <NumberInput label="Billed every how many" min={1} max={99} value={s.cycleEvery} onChange={(v) => set({ cycleEvery: v ?? 1 })} />
        <Select value={s.cycleUnit} onChange={(e) => set({ cycleUnit: e.target.value as Unit })}>
          <option value="day">days</option><option value="week">weeks</option><option value="month">months</option><option value="year">years</option>
        </Select>
        <span className="hint">(3 months = quarterly)</span>
      </div>
      <div className="grid2">
        <Field label="Next renewal date"><DateInput value={s.nextRenewal} onChange={(v) => v && set({ nextRenewal: v })} /></Field>
        {s.status === 'trial' && <Field label="Trial ends"><DateInput optional value={s.trialEnds} onChange={(v) => set({ trialEnds: v, nextRenewal: v || s.nextRenewal })} /></Field>}
        <Field label="Category"><CategorySelect value={s.categoryId} onChange={(v) => set({ categoryId: v })} /></Field>
        <Field label="Paid with" hint="A label only, never a full card number"><input value={s.paymentLabel ?? ''} onChange={(e) => set({ paymentLabel: e.target.value.replace(/\d{9,}/g, '') || undefined })} placeholder="e.g. HDFC card, UPI" /></Field>
      </div>
      <label className="check"><input type="checkbox" checked={!!s.autopay} onChange={(e) => set({ autopay: e.target.checked })} /> Autopay: paid automatically by bank or card (recorded as paid on the renewal date)</label>
      <Field label="Remind me (days before)"><OffsetsInput value={s.reminders} onChange={(v) => set({ reminders: v })} /></Field>
      {sub && sub.payments.length > 0 && <>
        <h2 className="sub-title">Payments</h2>
        <ul className="history">{sub.payments.map((p) => <li key={p.id}>{nice(p.date, true)} · {money(p.amount, state.settings.currency)}</li>)}</ul>
      </>}
    </Modal>
  )
}


/* ---------- Income ---------- */

export function IncomeForm({ income, onClose, initial }: { income?: IncomeSource; onClose: () => void; initial?: Partial<IncomeSource> }) {
  const { state, update, toast } = useApp()
  const [i, setI] = useState<IncomeSource>(income ?? {
    id: uid(), name: 'Salary', type: 'salary', amount: 0, every: 1, unit: 'month', nextDate: addMonths(today().slice(0, 8) + '01', 1), active: true, receipts: [], createdAt: today(), ...initial,
  })
  const [repeat, setRepeat] = useState(!!(income ? income.every : !initial))
  const [receivedNow, setReceivedNow] = useState(!income)
  const [recvDate, setRecvDate] = useState(today())
  const set = (p: Partial<IncomeSource>) => setI((x) => ({ ...x, ...p }))
  const ok = i.name.trim() && i.amount > 0
  return (
    <Modal title={income ? 'Edit income' : 'Add income'} onClose={onClose}
      footer={<>
        {income && <button className="btn danger ghost" onClick={async () => { if (await ask({ title: 'Delete this income?', body: 'Its history is deleted too.', ok: 'Delete', danger: true })) { update((d) => { d.incomes = d.incomes.filter((x) => x.id !== i.id) }); onClose() } }}>Delete</button>}
        <span className="spacer" /><button className="btn ghost" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={!ok} onClick={() => {
          let out: IncomeSource = repeat
            ? { ...i, name: i.name.trim(), anchorDay: i.nextDate ? anchorDayOf(i.nextDate) : undefined }
            : { ...i, name: i.name.trim(), every: undefined, unit: undefined, nextDate: undefined, active: false }
          if (receivedNow) out = { ...out, receipts: [{ id: uid(), date: recvDate, amount: out.amount }, ...out.receipts] }
          update((d) => { const k = d.incomes.findIndex((x) => x.id === out.id); if (k >= 0) d.incomes[k] = out; else d.incomes.unshift(out) })
          toast(income ? 'Income saved' : 'Income added'); onClose()
        }}>Save</button></>}>
      <div className="seg">
        {(['salary', 'business', 'freelance', 'rent', 'interest', 'other'] as IncomeType[]).map((t) => (
          <button key={t} aria-pressed={i.type === t} className={i.type === t ? 'seg-btn on' : 'seg-btn'} onClick={() => set({ type: t, name: !i.name || ['Salary', 'Business', 'Freelance', 'Rent', 'Interest', 'Other income'].includes(i.name) ? INCOME_LABEL[t] : i.name })}><IconText name={INCOME_ICON[t]} size={16}>{INCOME_LABEL[t]}</IconText></button>
        ))}
      </div>
      <div className="grid2">
        <Field label="Name"><input value={i.name} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label="Amount"><AmountInput currency={state.settings.currency} value={i.amount || undefined} onChange={(v) => set({ amount: v ?? 0 })} placeholder="e.g. 45,000" /></Field>
      </div>
      <label className="check"><input type="checkbox" checked={repeat} onChange={(e) => setRepeat(e.target.checked)} /> Repeats (salary, rent, interest)</label>
      {repeat && (
        <div className="repeat-box">
          <span>Every</span>
          <NumberInput label="Every how many" min={1} max={99} value={i.every ?? 1} onChange={(v) => set({ every: v ?? 1 })} />
          <Select value={i.unit ?? 'month'} onChange={(e) => set({ unit: e.target.value as Unit })}>
            <option value="week">weeks</option><option value="month">months</option><option value="year">years</option>
          </Select>
          <span>next on</span>
          <DateInput optional label="Next payment date" value={i.nextDate} onChange={(v) => set({ nextDate: v })} />
        </div>
      )}
      {!income && (
        <div className="repeat-box">
          <label className="check"><input type="checkbox" checked={receivedNow} onChange={(e) => setReceivedNow(e.target.checked)} /> Already received on</label>
          {receivedNow && <DateInput past label="Received on" value={recvDate} max={today()} onChange={(v) => v && setRecvDate(v)} />}
        </div>
      )}
      {income && income.receipts.length > 0 && <>
        <h2 className="sub-title">Received</h2>
        <ul className="history">{income.receipts.slice(0, 24).map((p) => <li key={p.id}>{nice(p.date, true)} · {money(p.amount, state.settings.currency)}</li>)}</ul>
      </>}
    </Modal>
  )
}

const INCOME_LABEL: Record<IncomeType, string> = { salary: 'Salary', business: 'Business', freelance: 'Freelance', rent: 'Rent', interest: 'Interest', other: 'Other income' }
const INCOME_ICON: Record<IncomeType, LineName> = { salary: 'income', business: 'store', freelance: 'code', rent: 'building', interest: 'bank', other: 'plus' }

/* ---------- Received money (not income) ---------- */

export const RECEIVED_LABEL: Record<ReceivedKind, string> = { onetime: 'One-time', gift: 'Gift', refund: 'Refund', cashback: 'Cashback', reimbursed: 'Reimbursed' }
const RECEIVED_ICON: Record<ReceivedKind, LineName> = { onetime: 'income', gift: 'gift', refund: 'undo', cashback: 'card', reimbursed: 'receipt' }
const RECEIVED_FROM_HINT: Record<ReceivedKind, string> = { onetime: 'Anyone, e.g. Dad, a friend, a client', gift: 'e.g. Uncle, friends', refund: 'e.g. Amazon, IRCTC', cashback: 'e.g. Credit card, Paytm', reimbursed: 'e.g. Office' }

/** "Gift from Uncle", "From Amma", "Refund from Amazon", or just the kind. */
export const receivedTitle = (r: ReceivedMoney) => (!r.from ? (r.kind === 'onetime' ? 'One-time money' : RECEIVED_LABEL[r.kind] ?? 'Received money') : r.kind === 'onetime' || !RECEIVED_LABEL[r.kind] ? `From ${r.from}` : `${RECEIVED_LABEL[r.kind]} from ${r.from}`)

export function ReceivedForm({ item, onClose, initial }: { item?: ReceivedMoney; onClose: () => void; initial?: Partial<ReceivedMoney> }) {
  const { state, update, toast } = useApp()
  const [r, setR] = useState<ReceivedMoney>(item ?? { id: uid(), date: today(), amount: 0, kind: 'onetime', createdAt: today(), ...initial })
  const set = (p: Partial<ReceivedMoney>) => setR((x) => ({ ...x, ...p }))
  return (
    <Modal title={item ? 'Edit received money' : 'Add received money'} onClose={onClose}
      footer={<>
        {item && <button className="btn danger ghost" onClick={() => {
          const old = item
          update((d) => { d.received = (d.received ?? []).filter((x) => x.id !== r.id) })
          toast('Received money deleted', () => update((d) => { d.received = [old, ...(d.received ?? [])] })); onClose()
        }}>Delete</button>}
        <span className="spacer" /><button className="btn ghost" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={!(r.amount > 0)} onClick={() => {
          const out: ReceivedMoney = { ...r, from: r.from?.trim() || undefined, note: r.note?.trim() || undefined }
          update((d) => { d.received ??= []; const k = d.received.findIndex((x) => x.id === out.id); if (k >= 0) d.received[k] = out; else d.received.unshift(out) })
          toast(item ? 'Saved' : 'Received money added'); onClose()
        }}>Save</button></>}>
      <p className="muted small">For money you got one time, from anyone, that does not repeat. It is kept apart from your regular income and does not change your savings rate.</p>
      <Field label="Amount"><AmountInput big currency={state.settings.currency} value={r.amount || undefined} onChange={(v) => set({ amount: v ?? 0 })} /></Field>
      <Field label="Type (optional)">
        <div className="seg">
          {(Object.keys(RECEIVED_LABEL) as ReceivedKind[]).map((k) => (
            <button key={k} aria-pressed={r.kind === k} className={r.kind === k ? 'seg-btn on' : 'seg-btn'} onClick={() => set({ kind: k })}><IconText name={RECEIVED_ICON[k]} size={16}>{RECEIVED_LABEL[k]}</IconText></button>
          ))}
        </div>
      </Field>
      <div className="grid2">
        <Field label="From"><input value={r.from ?? ''} onChange={(e) => set({ from: e.target.value })} placeholder={RECEIVED_FROM_HINT[r.kind]} /></Field>
        <Field label="Date"><DateInput past value={r.date} onChange={(v) => v && set({ date: v })} /></Field>
      </div>
      <Field label="Note"><input value={r.note ?? ''} onChange={(e) => set({ note: e.target.value })} placeholder="e.g. For college fees, sold old bike" /></Field>
    </Modal>
  )
}

/* ---------- Expenses ---------- */

export function ExpenseForm({ expense, onClose, initial }: { expense?: ManualExpense; onClose: () => void; initial?: Partial<ManualExpense> }) {
  const { state, update, toast } = useApp()
  const [e, setE] = useState<ManualExpense>(expense ?? { id: uid(), date: today(), amount: 0, categoryId: 'food', ...initial })
  const set = (p: Partial<ManualExpense>) => setE((x) => ({ ...x, ...p }))
  const hint = !expense && e.amount > 0 ? budgetHint(state, e.categoryId ?? '', e.amount) : null
  const cur = state.settings.currency
  const catName = state.categories.find((c) => c.id === e.categoryId)?.name ?? hint?.name
  return (
    <Modal title={expense ? 'Edit expense' : 'Add expense'} onClose={onClose}
      footer={<>
        {expense && <button className="btn danger ghost" onClick={() => { update((d) => { d.manualExpenses = d.manualExpenses.filter((x) => x.id !== e.id) }); toast('Expense deleted'); onClose() }}>Delete</button>}
        <span className="spacer" /><button className="btn ghost" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={!(e.amount > 0)} onClick={() => {
          update((d) => { const k = d.manualExpenses.findIndex((x) => x.id === e.id); if (k >= 0) d.manualExpenses[k] = e; else d.manualExpenses.unshift(e) })
          toast(expense ? 'Expense saved' : 'Expense added'); onClose()
        }}>Save</button></>}>
      <Field label="Amount"><AmountInput big currency={state.settings.currency} value={e.amount || undefined} onChange={(v) => set({ amount: v ?? 0 })} /></Field>
      {!expense && (
        <div className="mic-row">
          <MicButton label="Say it, e.g. Petrol 500" onText={(t) => void import('../lib/quick').then(({ parseEntry }) => {
            const r = parseEntry(t, today(), state)
            if (r.kind === 'expense') set({ amount: r.amount, date: r.date, ...(r.categoryId ? { categoryId: r.categoryId } : {}), note: r.note || undefined })
          })} />
          <span className="muted mic-hint">Or say it, e.g. "Petrol 500"</span>
        </div>
      )}
      <CatChips value={e.categoryId} onChange={(v) => set({ categoryId: v })} />
      {hint && (hint.over
        ? <p className="small neg budget-hint">This puts {catName} {money(-hint.after, cur)} over budget</p>
        : <p className="small muted budget-hint">{hint.name} budget: {money(hint.left, cur)} left, {hint.daysLeft} {hint.daysLeft === 1 ? 'day' : 'days'} to go</p>)}
      <div className="grid2">
        <Field label="Date"><DateInput past value={e.date} onChange={(v) => v && set({ date: v })} /></Field>
        <Field label="Note"><input value={e.note ?? ''} onChange={(x) => set({ note: x.target.value || undefined })} placeholder="e.g. Vegetables" /></Field>
      </div>
    </Modal>
  )
}

/** The 5 most used categories as chips, the rest behind a "More..." chip. */
function CatChips({ value, onChange }: { value?: string; onChange: (v: string) => void }) {
  const { state } = useApp()
  const [open, setOpen] = useState(false)
  const btn = useRef<HTMLButtonElement>(null)
  const top = useMemo(() => {
    const n: Record<string, number> = {}
    for (const x of state.manualExpenses) if (x.categoryId) n[x.categoryId] = (n[x.categoryId] ?? 0) + 1
    const order = state.categories.map((c, i) => ({ c, i, n: n[c.id] ?? 0 })).sort((a, b) => b.n - a.n || a.i - b.i).slice(0, 5).map((x) => x.c)
    const sel = state.categories.find((c) => c.id === value)
    return sel && !order.includes(sel) ? [...order.slice(0, 4), sel] : order
  }, [state.categories, state.manualExpenses, value])
  const rest = state.categories.filter((c) => !top.includes(c))
  return (
    <div className="cat-pick" role="group" aria-label="Category">
      {top.map((c) => (
        <button key={c.id} type="button" className={value === c.id ? 'cat-chip on' : 'cat-chip'} aria-pressed={value === c.id} style={{ ['--c' as string]: c.color }} onClick={() => onChange(c.id)}>{c.name}</button>
      ))}
      {rest.length > 0 && <button ref={btn} type="button" className="cat-chip cat-more" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>More…</button>}
      {open && (
        <Popover anchor={btn} label="All categories" focusInside onClose={(r) => { setOpen(false); if (r) btn.current?.focus() }}>
          <div className="menu" role="menu" data-cols="1">
            {rest.map((c) => <button key={c.id} type="button" role="menuitem" className="menu-item" onClick={() => { setOpen(false); onChange(c.id) }}><span className="dot" style={{ background: c.color }} /><span className="menu-l">{c.name}</span></button>)}
          </div>
        </Popover>
      )}
    </div>
  )
}

/* ---------- Budgets ---------- */

const PERIOD_LABEL: Record<BudgetPeriod, string> = { week: 'Weekly', month: 'Monthly', quarter: 'Quarterly', year: 'Yearly', custom: 'Custom dates' }

export function BudgetForm({ budget, onClose }: { budget?: Budget; onClose: () => void }) {
  const { state, update, toast } = useApp()
  const [b, setB] = useState<Budget>(budget ?? { id: uid(), name: '', amount: 0, period: 'month', createdAt: today() })
  const set = (p: Partial<Budget>) => setB((x) => ({ ...x, ...p }))
  const ok = b.amount > 0 && (b.period !== 'custom' || (b.start && b.end && b.start <= b.end))
  return (
    <Modal title={budget ? 'Edit budget' : 'New budget'} onClose={onClose}
      footer={<>
        {budget && <button className="btn danger ghost" onClick={() => { update((d) => { d.budgets = d.budgets.filter((x) => x.id !== b.id) }); toast('Budget deleted'); onClose() }}>Delete</button>}
        <span className="spacer" /><button className="btn ghost" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={!ok} onClick={() => {
          const cat = state.categories.find((c) => c.id === b.categoryId)
          const out = { ...b, name: b.name.trim() || (cat ? cat.name : 'All spending') }
          update((d) => { const k = d.budgets.findIndex((x) => x.id === out.id); if (k >= 0) d.budgets[k] = out; else d.budgets.push(out) })
          toast('Budget saved'); onClose()
        }}>Save</button></>}>
      <Field label="Time period">
        <div className="seg">
          {(Object.keys(PERIOD_LABEL) as BudgetPeriod[]).map((p) => <button key={p} aria-pressed={b.period === p} className={b.period === p ? 'seg-btn on' : 'seg-btn'} onClick={() => set({ period: p, rollover: p === 'month' ? b.rollover : undefined, start: p === 'custom' ? b.start ?? today() : undefined, end: p === 'custom' ? b.end ?? addDays(today(), 29) : undefined })}>{PERIOD_LABEL[p]}</button>)}
        </div>
      </Field>
      {b.period === 'custom' && (
        <div className="grid2">
          <Field label="From"><DateInput value={b.start} max={b.end} onChange={(v) => v && set({ start: v })} /></Field>
          <Field label="To"><DateInput value={b.end} min={b.start} onChange={(v) => v && set({ end: v })} /></Field>
        </div>
      )}
      <div className="grid2">
        <Field label="Applies to"><Select value={b.categoryId ?? ''} onChange={(e) => set({ categoryId: e.target.value || undefined })}>
          <option value="">All spending</option>
          {state.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select></Field>
        <Field label="Limit"><AmountInput currency={state.settings.currency} value={b.amount || undefined} onChange={(v) => set({ amount: v ?? 0 })} /></Field>
      </div>
      <Field label="Name (optional)"><input value={b.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Diwali shopping" /></Field>
      <div className="grid2">
        <Field label="Warn me at"><Select value={String(Math.round((b.warnAt ?? 0.8) * 100))} onChange={(e) => set({ warnAt: Number(e.target.value) / 100 })}>
          {[50, 60, 70, 80, 90, 95].map((n) => <option key={n} value={n}>{n}%</option>)}
        </Select></Field>
      </div>
      {b.period === 'month' && <label className="check"><input type="checkbox" checked={!!b.rollover} onChange={(e) => set({ rollover: e.target.checked || undefined })} /> Carry over unspent money to next month</label>}
      <p className="hint">You'll get an alert at {Math.round((b.warnAt ?? 0.8) * 100)}% and when the limit is crossed. Spending counts expenses you add, services, paid bills and subscription payments.</p>
    </Modal>
  )
}

function BudgetCard({ b, i, onOpen }: { b: Budget; i: number; onOpen: () => void }) {
  const { state } = useApp()
  const cur = state.settings.currency
  const info = budgetInfo(state, b)
  const tone = info.state === 'over' ? 'over' : info.state === 'warn' ? 'warn' : 'ok'
  return (
    <button className={`card budget-card lift enter b-${tone}`} style={stagger(i)} onClick={onOpen}>
      <Ring pct={info.pct} tone={tone} size={92}><b>{Math.round(info.pct * 100)}%</b><small>used</small></Ring>
      <span className="budget-body">
        <span className="budget-name">{b.name}{paceOver(info) && <span className="pace-tag">Spending too fast</span>}</span>
        <span className="muted small">{PERIOD_LABEL[b.period]} · {nice(info.range.from)} to {nice(info.range.to)}</span>
        <span className="budget-nums"><b><AnimatedNumber value={info.spent} format={(n) => money(n, cur)} /></b> <span className="muted">of {money(info.limit, cur)}</span>{info.carried > 0 && <span className="muted small"> ({money(b.amount, cur)} + {money(info.carried, cur)} carried over)</span>}</span>
        <span className={`small ${info.left < 0 ? 'neg' : ''}`}>
          {info.left >= 0 ? `${money(info.left, cur)} left · ${money(Math.round(info.perDay), cur)}/day for ${info.daysLeft} days` : `${money(-info.left, cur)} over budget`}
        </span>
        {info.state !== 'over' && info.projected > info.limit && <span className="small warn-text">At this pace: {money(Math.round(info.projected), cur)} by {nice(info.range.to)}</span>}
      </span>
    </button>
  )
}

function SuggestBudgets({ onClose }: { onClose: () => void }) {
  const { state, update, toast } = useApp()
  const cur = state.settings.currency
  const { rows, fullMonths } = useMemo(() => suggestBudgets(state), [state])
  const [on, setOn] = useState<Record<string, boolean>>(() => Object.fromEntries(rows.map((r) => [r.categoryId, !r.hasBudget])))
  const [amt, setAmt] = useState<Record<string, number>>(() => Object.fromEntries(rows.map((r) => [r.categoryId, r.suggested])))
  const picked = rows.filter((r) => on[r.categoryId] && (amt[r.categoryId] ?? 0) > 0)
  return (
    <Modal title="Set up from my spending" onClose={onClose}
      footer={<><span className="spacer" /><button className="btn ghost" onClick={onClose}>Cancel</button>
        {fullMonths >= 1 && <button className="btn primary" disabled={!picked.length} onClick={() => {
          update((d) => { for (const r of picked) d.budgets.push({ id: uid(), name: r.name, categoryId: r.categoryId, amount: amt[r.categoryId], period: 'month', createdAt: today() }) })
          toast(`${picked.length} budget${picked.length > 1 ? 's' : ''} created`); onClose()
        }}>Create {picked.length} {picked.length === 1 ? 'budget' : 'budgets'}</button>}</>}>
      {fullMonths < 1 ? <p className="muted">Add expenses for a month first, then Remember can suggest budgets.</p>
        : !rows.length ? <p className="muted">No category has enough spending to suggest a budget yet.</p>
        : <>
          <p className="hint">Based on your average over the last {fullMonths} full {fullMonths === 1 ? 'month' : 'months'}. Change any amount before you create them.</p>
          <ul className="suggest-list">
            {rows.map((r) => (
              <li key={r.categoryId} className="suggest-row">
                <label className="check"><input type="checkbox" checked={!!on[r.categoryId]} onChange={(e) => setOn((x) => ({ ...x, [r.categoryId]: e.target.checked }))} aria-label={`Budget for ${r.name}`} /> <span><b>{r.name}</b><span className="muted small"> · you spend about {money(Math.round(r.avg), cur)}/month{r.hasBudget ? ' · has a budget' : ''}</span></span></label>
                <AmountInput currency={cur} value={amt[r.categoryId] || undefined} onChange={(v) => setAmt((x) => ({ ...x, [r.categoryId]: v ?? 0 }))} />
              </li>
            ))}
          </ul>
        </>}
    </Modal>
  )
}

/* ---------- Page ---------- */

type View = 'overview' | 'report' | 'bills' | 'budgets' | 'goals' | 'owed' | 'groups' | 'trading' | 'networth' | 'income' | 'received' | 'expenses' | 'subs'
const VIEWS: [View, string][] = [['overview', 'Overview'], ['expenses', 'Expenses'], ['budgets', 'Budgets'], ['bills', 'Bills'], ['subs', 'Subscriptions'], ['income', 'Income'], ['received', 'Received'], ['goals', 'Savings'], ['networth', 'Net worth'], ['report', 'Report'], ['owed', 'Owed'], ['groups', 'Groups'], ['trading', 'Trading']]

function PeriodPicker({ period, setPeriod, range, setRange }: { period: BudgetPeriod; setPeriod: (p: BudgetPeriod) => void; range: Range; setRange: (r: Range) => void }) {
  return (
    <div className="period">
      <div className="period-row">
        <Select className="period-sel" aria-label="Period" value={period} onChange={(e) => { const p = e.target.value as BudgetPeriod; setPeriod(p); setRange(p === 'custom' ? { from: addDays(today(), -29), to: today() } : periodRange(p)) }}>
          {(['week', 'month', 'quarter', 'year', 'custom'] as BudgetPeriod[]).map((p) => <option key={p} value={p}>{p === 'custom' ? 'Custom' : p[0].toUpperCase() + p.slice(1)}</option>)}
        </Select>
        {period !== 'custom' && (
          <span className="period-nav">
            <button className="icon-btn" aria-label="Previous" onClick={() => setRange(shiftRange(period, range, -1))}><LineIcon name="chevLeft" size={18} /></button>
            <b className="period-range">{rangeLabel(range.from, range.to, period)}</b>
            <button className="icon-btn" aria-label="Next" onClick={() => setRange(shiftRange(period, range, 1))}><LineIcon name="chevRight" size={18} /></button>
          </span>
        )}
      </div>
      {period === 'custom' && (
        <span className="period-nav period-custom">
          <DateInput label="From" value={range.from} max={range.to} onChange={(v) => v && setRange({ ...range, from: v })} />
          <span>to</span>
          <DateInput label="To" value={range.to} min={range.from} onChange={(v) => v && setRange({ ...range, to: v })} />
        </span>
      )}
    </div>
  )
}

export default function Money() {
  const { state, update, toast, focus } = useApp()
  const [view, setView] = useState<View>('overview')
  const [edit, setEdit] = useState<null | { sub?: Subscription } | { income?: IncomeSource } | { expense?: ManualExpense } | { budget?: Budget } | { received?: ReceivedMoney }>(null)
  const [period, setPeriod] = useState<BudgetPeriod>('month')
  const [suggesting, setSuggesting] = useState(false)
  const [range, setRange] = useState<Range>(periodRange('month'))
  const cur = state.settings.currency
  const ref = today()
  const sortedBudgets = useMemo(() => [...state.budgets].sort((x, y) => budgetInfo(state, y).pct - budgetInfo(state, x).pct), [state])

  useEffect(() => {
    if (!focus) return
    const s = state.subscriptions.find((x) => x.id === focus)
    if (s) { setView('subs'); setEdit({ sub: s }); return }
    const inc = state.incomes.find((x) => x.id === focus)
    if (inc) { setView('income'); return }
    const rc = state.received?.find((x) => x.id === focus)
    if (rc) { setView('received'); setEdit({ received: rc }); return }
    if (state.budgets.some((x) => x.id === focus)) setView('budgets')
    if (state.savingsGoals?.some((x) => x.id === focus)) setView('goals')
    if (state.people?.some((x) => x.id === focus)) setView('owed')
    if (state.groups?.some((x) => x.id === focus)) { setView('groups'); setGroupId(focus) }
    const gx = state.groups?.find((g) => g.expenses.some((x) => x.id === focus))
    if (gx) { setView('groups'); setGroupId(gx.id) }
    if (state.trades?.some((x) => x.id === focus)) setView('trading')
    if (state.accounts?.some((x) => x.id === focus)) setView('networth')
    if (focus === 'bills' || focus === 'budgets' || focus === 'report' || focus === 'owed' || focus === 'groups' || focus === 'trading' || focus === 'goals' || focus === 'networth' || focus === 'received') setView(focus)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus])

  const fmtM = (n: number) => money(n, cur)
  const spent = useMemo(() => spentIn(state, range), [state, range])
  const earned = useMemo(() => incomeIn(state, range), [state, range])
  const totalSpent = spent.reduce((t, e) => t + e.amount, 0)
  const totalIn = earned.reduce((t, e) => t + e.amount, 0)
  const got = useMemo(() => receivedIn(state, range), [state, range])
  const totalGot = got.reduce((t, e) => t + e.amount, 0)
  const saved = totalIn - totalSpent
  const rate = totalIn > 0 ? saved / totalIn : 0
  const byCat = Object.entries(spent.reduce<Record<string, number>>((m, e) => { const k = e.categoryId ?? 'other'; m[k] = (m[k] ?? 0) + e.amount; return m }, {}))
    .map(([k, v]) => { const c = state.categories.find((x) => x.id === k); return { label: c?.name ?? 'Other', value: v, color: c?.color ?? '#888' } })
    .sort((a, b) => b.value - a.value)
  const maxCat = Math.max(1, ...byCat.map((c) => c.value))
  const flow = monthsBack(6, ref).map((r) => ({
    label: nice(r.from).replace(/^1 /, ''),
    inc: incomeIn(state, r).reduce((t, e) => t + e.amount, 0),
    out: spentIn(state, r).reduce((t, e) => t + e.amount, 0),
  }))
  const maxFlow = Math.max(1, ...flow.flatMap((f) => [f.inc, f.out]))
  const expected = expectedIncome(state, { from: ref, to: addDays(ref, 30) })
  const upcoming = upcomingObligations(state, 30, ref)

  const subs = [...state.subscriptions].sort((a, b) => (subDue(a) ?? '9999').localeCompare(subDue(b) ?? '9999'))
  const live = subs.filter((s) => s.status === 'active' || s.status === 'trial')
  const monthlySubs = live.reduce((t, s) => t + monthlyEquivalent(s), 0)
  const monthlyIn = state.incomes.reduce((t, i) => t + monthlyIncome(i), 0)
  const [addingGoal, setAddingGoal] = useState(false)
  const [adding, setAdding] = useState<null | 'owed' | 'groups' | 'trading'>(null)
  const [addingAccount, setAddingAccount] = useState(false)
  const worth = useMemo(() => netWorth(state, ref).total, [state, ref])
  const [groupId, setGroupId] = useState<string | null>(null)
  const totals = peopleTotals(state.people ?? [])
  const inSavings = (state.savingsGoals ?? []).reduce((n, g) => n + goalInfo(g).saved, 0)
  const trading = useMemo(() => tradeStats(state.trades ?? []), [state.trades])
  // the header add button follows the open view
  const addLabel = view === 'goals' ? 'New savings goal' : view === 'owed' ? 'Add money owed' : view === 'groups' ? (groupId && state.groups?.some((g) => g.id === groupId) ? null : 'New group') : view === 'trading' ? 'New trade' : view === 'networth' ? 'New account'
    : view === 'budgets' ? 'New budget' : view === 'income' ? 'Add income' : view === 'received' ? 'Add received money' : view === 'subs' ? 'New subscription' : view === 'bills' ? 'New bill' : 'Add expense'
  const add = () => (view === 'goals' ? setAddingGoal(true) : view === 'networth' ? setAddingAccount(true) : view === 'owed' || view === 'groups' || view === 'trading' ? setAdding(view)
    : setEdit(view === 'budgets' ? { budget: undefined } : view === 'income' ? { income: undefined } : view === 'received' ? { received: undefined } : view === 'subs' || view === 'bills' ? { sub: undefined } : { expense: undefined }))
  usePageAdd(addLabel, add)

  return (
    <div className={view === 'overview' || view === 'report' ? 'page' : 'page narrow'}>
      <div className="toolbar sticky-tools">
        <SubNav items={VIEWS} value={view} label="Money sections" show={{ phone: 3, tablet: 5, wide: 7 }}
          onChange={(v) => { setView(v); if (v === 'groups' && view === 'groups') setGroupId(null) }} />
      </div>

      <div key={view} className="fade-in">
      {view === 'overview' && <>
        <PeriodPicker period={period} setPeriod={setPeriod} range={range} setRange={setRange} />
        {totalIn === 0 && totalSpent === 0 && <Empty place="money-overview" action={{ onClick: () => setEdit({ expense: undefined }) }} />}
        <div className="cards">
          <div className="card stat enter tint-ok" style={stagger(0)}><span className="stat-label">Income</span><span className="stat-n"><AnimatedNumber value={totalIn} format={fmtM} /></span></div>
          <div className="card stat enter tint-bad" style={stagger(1)}><span className="stat-label">Spent</span><span className="stat-n"><AnimatedNumber value={totalSpent} format={fmtM} /></span></div>
          <div className="card stat enter tint-brand" style={stagger(2)}><span className="stat-label">{saved >= 0 ? 'Saved' : 'Overspent'}</span><span className={`stat-n ${saved < 0 ? 'neg' : ''}`}><AnimatedNumber value={Math.abs(saved)} format={fmtM} /></span></div>
          <div className="card stat enter ring-stat" style={stagger(3)}><span className="stat-label">Savings rate</span><span className="ring-line"><Ring pct={Math.max(0, rate)} size={40} stroke={5} tone={rate >= 0.2 ? 'ok' : rate >= 0 ? 'warn' : 'over'} /><span className={`stat-n ${rate < 0 ? 'neg' : ''}`}>{Math.round(rate * 100)}%</span></span></div>
        </div>
        <div className="two-col">
          <div className="card enter" style={stagger(4)}>
            <h2 className="sub-title">Cash flow, last 6 months</h2>
            {maxFlow <= 1 ? <p className="muted">No income or spending in the last 6 months yet.</p> : <><div className="flow">
              {flow.map((f) => (
                <div key={f.label} className={`flow-col${f.inc || f.out ? '' : ' empty'}`} title={`${f.label}: in ${fmtM(f.inc)}, out ${fmtM(f.out)}`}>
                  <div className="flow-bars">
                    <span className="fb in" style={{ height: `${(f.inc / maxFlow) * 100}%` }} />
                    <span className="fb out" style={{ height: `${(f.out / maxFlow) * 100}%` }} />
                  </div>
                  <span className="flow-label">{f.label}</span>
                </div>
              ))}
            </div>
            <div className="legend"><span><i className="lg in" /> Income</span><span><i className="lg out" /> Spending</span></div></>}
          </div>
          <div className="card enter" style={stagger(5)}>
            <h2 className="sub-title">Where the money went</h2>
            {byCat.length ? <div className="bars bars-neutral">{byCat.map((r, k) => (
              <div key={r.label} className={`bar-row enter${k === 0 ? ' is-top' : ''}`} style={stagger(k)}>
                <span className="bar-label">{r.label}</span>
                <Progress pct={r.value / maxCat} tone="cat" />
                <span className="bar-val">{fmtM(r.value)}</span>
              </div>
            ))}</div> : <p className="muted">No spending in this period.</p>}
          </div>
          <div className="card enter" style={stagger(6)}>
            <h2 className="sub-title">Next 30 days</h2>
            <ul className="timeline">
              {[...expected.map((e) => ({ ...e, kind: 'in' as const })), ...upcoming.map((u) => ({ date: u.date, name: u.label, amount: u.amount, kind: 'out' as const }))]
                .sort((a, b) => (a.date < b.date ? -1 : 1)).slice(0, 10).map((r, k) => (
                  <li key={k} className={`tl-${r.kind}`}><span className="tl-date">{nice(r.date)}</span><span>{r.name}</span><b>{r.kind === 'in' ? '+' : '−'}{fmtM(r.amount)}</b></li>
                ))}
              {!expected.length && !upcoming.length && <li className="muted tl-empty">No bills or income due in the next 30 days.</li>}
            </ul>
          </div>
          <div className="card enter" style={stagger(7)}>
            <h2 className="sub-title">Beyond spending</h2>
            <ul className="mini-list two rows-nav">
              <li><button className="row-link" onClick={() => setView('networth')}><span>Net worth</span><b>{fmtM(worth)}</b><LineIcon name="chevRight" size={16} /></button></li>
              <li><button className="row-link" onClick={() => setView('received')}><span>Received, not income</span><b>{totalGot ? '+' : ''}{fmtM(totalGot)}</b><LineIcon name="chevRight" size={16} /></button></li>
              <li><button className="row-link" onClick={() => setView('owed')}><span>People owe you</span><b >{fmtM(totals.owedToMe)}</b><LineIcon name="chevRight" size={16} /></button></li>
              <li><button className="row-link" onClick={() => setView('owed')}><span>You owe</span><b className={totals.iOwe ? 'down' : ''}>{fmtM(totals.iOwe)}</b><LineIcon name="chevRight" size={16} /></button></li>
              <li><button className="row-link" onClick={() => setView('goals')}><span>In savings goals</span><b>{fmtM(inSavings)}</b><LineIcon name="chevRight" size={16} /></button></li>
              <li><button className="row-link" onClick={() => setView('trading')}><span>Trading, booked</span><b>{trading.realized < 0 ? '−' : trading.realized > 0 ? '+' : ''}{fmtM(Math.abs(trading.realized))}</b><LineIcon name="chevRight" size={16} /></button></li>
            </ul>
          </div>
          <div className="card enter" style={stagger(8)}>
            <h2 className="sub-title">Budgets now</h2>
            {state.budgets.length ? state.budgets.slice(0, 5).map((b) => { const bi = budgetInfo(state, b); const tone = bi.state === 'over' ? 'over' : bi.state === 'warn' ? 'warn' : 'ok'; return (
              <div key={b.id} className="mini-budget"><span>{b.name}</span><Progress pct={bi.pct} tone={tone} /><span className="small muted">{Math.round(bi.pct * 100)}%</span></div>
            ) }) : <p className="muted">No budgets yet. <button className="linklike link" onClick={() => setView('budgets')}>Create one</button></p>}
          </div>
        </div>
      </>}

      {view === 'budgets' && (state.budgets.length === 0
        ? <Empty place="money-budgets" action={{ onClick: add }}><p><button className="btn ghost" onClick={() => setSuggesting(true)}>Set up from my spending</button></p></Empty>
        : <>
          <div className="section-row budget-tools"><h2 className="sub-title">Budgets</h2><button className="btn ghost sm" onClick={() => setSuggesting(true)}>Set up from my spending</button></div>
          <div className="budget-grid">{sortedBudgets.map((b, k) => <BudgetCard key={b.id} b={b} i={k} onOpen={() => setEdit({ budget: b })} />)}</div>
        </>)}

      {view === 'income' && <>
        <div className="stat-card stat-3 enter" style={stagger(0)}>
          <div className="stat"><span className="stat-label">Regular / month</span><span className="stat-n"><AnimatedNumber value={monthlyIn} format={fmtM} /></span></div>
          <div className="stat"><span className="stat-label">Received this month</span><span className="stat-n"><AnimatedNumber value={incomeIn(state, periodRange('month')).reduce((t, e) => t + e.amount, 0)} format={fmtM} /></span></div>
          <div className="stat"><span className="stat-label">Next payday</span><span className="stat-n next-date">{expected[0] ? nice(expected[0].date) : '—'}</span></div>
        </div>
        {state.incomes.length === 0 ? <Empty place="money-income" action={{ onClick: add }} /> : (
          <ul className="list">
            {state.incomes.map((i, k) => (
              <li key={i.id} className="row row-ok enter" style={stagger(k)}>
                <span className="row-icon big" aria-hidden><LineIcon name={INCOME_ICON[i.type]} size={20} /></span>
                <button className="row-main linklike" onClick={() => setEdit({ income: i })}>
                  <span className="row-title">{i.name} <span className="muted">{money(i.amount, cur)}{i.every && i.unit ? ` / ${unitLabel(i.every, i.unit).replace(/^1 /, '')}` : ''}</span></span>
                  <span className="row-sub">{i.nextDate && i.active ? `Next ${nice(i.nextDate)} (${relative(i.nextDate, ref)})` : 'One-time'}{i.receipts[0] ? ` · last received ${nice(i.receipts[0].date)}` : ''}</span>
                </button>
                <span className="row-actions">
                  {i.active && i.nextDate && <button className="btn primary sm" onClick={() => { update((d) => { const x = d.incomes.findIndex((y) => y.id === i.id); d.incomes[x] = receiveIncome(d.incomes[x], ref) }); toast(`${i.name} received`) }}>Received</button>}
                </span>
              </li>
            ))}
          </ul>
        )}
        {earned.length > 0 && <>
          <h2 className="sub-title">Received {nice(range.from)} – {nice(range.to)}</h2>
          <ul className="history">{earned.map((e) => <li key={e.id}>{nice(e.date, true)} · {e.name} · {money(e.amount, cur)}</li>)}</ul>
        </>}
      </>}

      {view === 'received' && <>
        <PeriodPicker period={period} setPeriod={setPeriod} range={range} setRange={setRange} />
        <div className="cards">
          <div className="card stat enter tint-ok" style={stagger(0)}><span className="stat-label">Received in period</span><span className="stat-n"><AnimatedNumber value={totalGot} format={fmtM} /></span></div>
          <div className="card stat enter" style={stagger(1)}><span className="stat-label">Entries</span><span className="stat-n">{got.length}</span></div>
          <div className="card stat enter" style={stagger(2)}><span className="stat-label">All time</span><span className="stat-n"><AnimatedNumber value={(state.received ?? []).reduce((t, e) => t + e.amount, 0)} format={fmtM} /></span></div>
        </div>
        {got.length > 0 && (() => {
          const by = (Object.keys(RECEIVED_LABEL) as ReceivedKind[]).map((k) => ({ k, v: got.filter((x) => x.kind === k).reduce((t, x) => t + x.amount, 0) })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v)
          const max = Math.max(1, ...by.map((x) => x.v))
          return by.length > 1 && <div className="card enter" style={stagger(3)}>
            <h2 className="sub-title">By kind</h2>
            <div className="bars">{by.map((x) => (
              <div key={x.k} className="bar-row"><span className="bar-label"><LineIcon name={RECEIVED_ICON[x.k]} size={16} /> {RECEIVED_LABEL[x.k]}</span><Progress pct={x.v / max} tone="ok" /><span className="bar-val">{fmtM(x.v)}</span></div>
            ))}</div>
          </div>
        })()}
        {got.length === 0 ? <Empty place="money-received" action={{ onClick: add }} /> : (
          <ul className="list">
            {got.map((e, k) => (
              <li key={e.id} className="row row-ok enter" style={stagger(k)}>
                <span className="row-icon" aria-hidden><LineIcon name={RECEIVED_ICON[e.kind]} size={20} /></span>
                <button className="row-main linklike" onClick={() => setEdit({ received: e })}>
                  <span className="row-title">{receivedTitle(e)}</span>
                  <span className="row-sub">{nice(e.date)}{e.note ? ` · ${e.note}` : ''}</span>
                </button>
                <b className="amount up">+{money(e.amount, cur)}</b>
              </li>
            ))}
          </ul>
        )}
      </>}

      {view === 'expenses' && <>
        <PeriodPicker period={period} setPeriod={setPeriod} range={range} setRange={setRange} />
        <div className="cards">
          <div className="card stat enter tint-bad" style={stagger(0)}><span className="stat-label">Spent in period</span><span className="stat-n"><AnimatedNumber value={totalSpent} format={fmtM} /></span></div>
          <div className="card stat enter" style={stagger(1)}><span className="stat-label">Entries</span><span className="stat-n">{spent.length}</span></div>
        </div>
        {spent.length === 0 ? <Empty place="money-expenses" action={{ onClick: add }} /> : (
          <ul className="list">
            {spent.map((e, k) => (
              <li key={(e.id ?? '') + k} className="row enter" style={stagger(k)}>
                <span className="row-icon" aria-hidden><LineIcon name={e.source === 'manual' ? 'receipt' : e.source === 'service' ? 'wrench' : e.source === 'subscription' ? 'repeat' : e.source === 'group' ? 'users' : 'check'} size={20} /></span>
                <button className="row-main linklike" onClick={() => {
                  const m = state.manualExpenses.find((x) => x.id === e.id)
                  if (m) { setEdit({ expense: m }); return }
                  const g = e.source === 'group' ? state.groups?.find((x) => x.expenses.some((y) => y.id === e.id)) : undefined
                  if (g) { setGroupId(g.id); setView('groups') }
                }}>
                  <span className="row-title">{e.label}</span>
                  <span className="row-sub"><CatDot id={e.categoryId} sep />{nice(e.date)}{e.source === 'group' ? ' · your share' : e.source !== 'manual' ? ` · from ${e.source}` : ''}</span>
                </button>
                <b className="amount">−{money(e.amount, cur)}</b>
              </li>
            ))}
          </ul>
        )}
      </>}

      {view === 'report' && <ReportView />}
      {view === 'bills' && <BillsView onEditSub={(id) => setEdit({ sub: state.subscriptions.find((x) => x.id === id) })} />}
      {view === 'goals' && <GoalsView adding={addingGoal} setAdding={setAddingGoal} />}
      {view === 'owed' && <OwedView adding={adding === 'owed'} setAdding={(v) => setAdding(v ? 'owed' : null)} />}
      {view === 'groups' && <GroupsView adding={adding === 'groups'} setAdding={(v) => setAdding(v ? 'groups' : null)} openId={groupId} setOpenId={setGroupId} />}
      {view === 'networth' && <Suspense fallback={null}><NetWorthView adding={addingAccount} setAdding={setAddingAccount} /></Suspense>}
      {view === 'trading' && <TradingView adding={adding === 'trading'} setAdding={(v) => setAdding(v ? 'trading' : null)} />}

      {view === 'subs' && <>
        <div className="stat-card stat-3 enter" style={stagger(0)}>
          <div className="stat"><span className="stat-label">Per month</span><span className="stat-n"><AnimatedNumber value={monthlySubs} format={fmtM} /></span><span className="cap">{live.length} active</span></div>
          <div className="stat"><span className="stat-label">Per year</span><span className="stat-n"><AnimatedNumber value={monthlySubs * 12} format={fmtM} /></span></div>
          <div className="stat"><span className="stat-label">Trials</span><span className="stat-n">{subs.filter((s) => s.status === 'trial').length}</span><span className="cap">running</span></div>
        </div>
        {subs.length === 0 ? <Empty place="money-subscriptions" action={{ onClick: add }} /> : (
          <ul className="list">
            {subs.map((s, k) => {
              const st = subStatus(s, ref)
              const due = subDue(s)
              return (
                <li key={s.id} className={`row row-${st} sub-row${s.status === 'active' ? ' has-paid' : ''} enter`} style={stagger(k)}>
                  <span className="row-icon" aria-hidden><LineIcon name="repeat" size={20} /></span>
                  <button className="row-main linklike" onClick={() => setEdit({ sub: s })}>
                    <span className="row-title">{s.name} <span className="muted">{money(s.amount, cur)} / {unitLabel(s.cycleEvery, s.cycleUnit).replace(/^1 /, '')}</span></span>
                    <span className="row-sub"><CatDot id={s.categoryId} sep />{s.status === 'trial' ? `Trial ends ${nice(due)} (${relative(due!, ref)})` : s.status === 'cancelled' ? `Cancelled ${nice(s.cancelledAt)}` : s.status === 'paused' ? 'Paused' : `Renews ${nice(due)} (${relative(due!, ref)})`}{s.paymentLabel ? ` · ${s.paymentLabel}` : ''}</span>
                  </button>
                  {s.status === 'trial' ? <Pill status={st} text="Trial" /> : s.status === 'cancelled' ? <Pill status="none" text="Cancelled" /> : <Pill status={st} />}
                  <span className="row-actions">
                    {s.status === 'active' && <button className="btn primary sm" onClick={() => { update((d) => { const i = d.subscriptions.findIndex((x) => x.id === s.id); d.subscriptions[i] = renewSub(d.subscriptions[i], ref) }); toast('Payment recorded, next renewal moved') }}>Paid</button>}
                    <MoreMenu label={`More for ${s.name}`} items={[
                      { label: 'Edit', icon: 'review', onClick: () => setEdit({ sub: s }) },
                      { label: 'Mark cancelled', icon: 'close', danger: true, hidden: s.status === 'cancelled', onClick: () => { update((d) => { const x = d.subscriptions.find((y) => y.id === s.id)!; x.status = 'cancelled'; x.cancelledAt = ref }); toast('Marked cancelled') } },
                    ]} />
                  </span>
                </li>
              )
            })}
          </ul>
        )}
      </>}
      </div>

      {edit && 'sub' in edit && <SubscriptionForm sub={edit.sub} onClose={() => setEdit(null)} />}
      {edit && 'income' in edit && <IncomeForm income={edit.income} onClose={() => setEdit(null)} />}
      {edit && 'received' in edit && <ReceivedForm item={edit.received} onClose={() => setEdit(null)} />}
      {edit && 'expense' in edit && <ExpenseForm expense={edit.expense} onClose={() => setEdit(null)} />}
      {suggesting && <SuggestBudgets onClose={() => setSuggesting(false)} />}
      {edit && 'budget' in edit && <BudgetForm budget={edit.budget} onClose={() => setEdit(null)} />}
    </div>
  )
}
