import { useEffect, useMemo, useState } from 'react'
import { addMonths, monthKey, nice, relative, today, unitLabel, type Unit } from '../lib/dates'
import { anchorDayOf, expenses, monthlyEquivalent, renewSub, subDue, subStatus, uid, upcomingObligations } from '../lib/engine'
import type { SubStatus, Subscription } from '../lib/types'
import { CatDot, CategorySelect, Empty, Field, Modal, OffsetsInput, Pill, money, num, useApp } from '../ui'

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
        {sub && <button className="btn danger ghost" onClick={() => { if (confirm('Delete this subscription and its payments?')) { update((d) => { d.subscriptions = d.subscriptions.filter((x) => x.id !== s.id) }); onClose() } }}>Delete</button>}
        <span className="spacer" /><button className="btn ghost" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={!ok} onClick={() => {
          const out = { ...s, name: s.name.trim(), anchorDay: anchorDayOf(s.nextRenewal) }
          update((d) => { const i = d.subscriptions.findIndex((x) => x.id === s.id); if (i >= 0) d.subscriptions[i] = out; else d.subscriptions.unshift(out) })
          toast('Subscription saved'); onClose()
        }}>Save</button></>}>
      <Field label="Name"><input value={s.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Netflix, gym, broadband" /></Field>
      <div className="grid2">
        <Field label={`Amount (${state.settings.currency})`}><input inputMode="decimal" value={s.amount || ''} onChange={(e) => set({ amount: num(e.target.value) ?? 0 })} /></Field>
        <Field label="Status">
          <select value={s.status} onChange={(e) => set({ status: e.target.value as SubStatus, cancelledAt: e.target.value === 'cancelled' ? today() : undefined })}>
            <option value="trial">Free trial</option><option value="active">Active</option><option value="paused">Paused</option><option value="cancelled">Cancelled</option>
          </select>
        </Field>
      </div>
      <div className="repeat-box">
        <span>Billed every</span>
        <input className="w-num" type="number" min={1} value={s.cycleEvery} onChange={(e) => set({ cycleEvery: Math.max(1, Number(e.target.value) || 1) })} />
        <select value={s.cycleUnit} onChange={(e) => set({ cycleUnit: e.target.value as Unit })}>
          <option value="day">days</option><option value="week">weeks</option><option value="month">months</option><option value="year">years</option>
        </select>
        <span className="hint">(3 months = quarterly)</span>
      </div>
      <div className="grid2">
        <Field label="Next renewal date"><input type="date" value={s.nextRenewal} onChange={(e) => set({ nextRenewal: e.target.value })} /></Field>
        {s.status === 'trial' && <Field label="Trial ends"><input type="date" value={s.trialEnds ?? ''} onChange={(e) => set({ trialEnds: e.target.value || undefined, nextRenewal: e.target.value || s.nextRenewal })} /></Field>}
        <Field label="Category"><CategorySelect value={s.categoryId} onChange={(v) => set({ categoryId: v })} /></Field>
        <Field label="Paid with" hint="A label only, never a full card number"><input value={s.paymentLabel ?? ''} onChange={(e) => set({ paymentLabel: e.target.value.replace(/\d{9,}/g, '') || undefined })} placeholder="e.g. HDFC card, UPI" /></Field>
      </div>
      <Field label="Remind me (days before)"><OffsetsInput value={s.reminders} onChange={(v) => set({ reminders: v })} /></Field>
      {sub && sub.payments.length > 0 && <>
        <h3 className="sub-title">Payments</h3>
        <ul className="history">{sub.payments.map((p) => <li key={p.id}>{nice(p.date, true)} · {money(p.amount, state.settings.currency)}</li>)}</ul>
      </>}
    </Modal>
  )
}

function Bars({ rows, currency }: { rows: { label: string; value: number; color?: string }[]; currency: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value))
  return (
    <div className="bars">
      {rows.map((r) => (
        <div key={r.label} className="bar-row">
          <span className="bar-label">{r.label}</span>
          <span className="bar-track"><span className="bar-fill" style={{ width: `${(r.value / max) * 100}%`, background: r.color }} /></span>
          <span className="bar-val">{money(r.value, currency)}</span>
        </div>
      ))}
    </div>
  )
}

export default function Money() {
  const { state, update, toast, focus } = useApp()
  const [view, setView] = useState<'subs' | 'spend'>('subs')
  const [edit, setEdit] = useState<Subscription | null>(null)
  const [month, setMonth] = useState(monthKey(today()))
  const cur = state.settings.currency
  const ref = today()

  useEffect(() => {
    const s = focus && state.subscriptions.find((x) => x.id === focus)
    if (s) { setView('subs'); setEdit(s) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus])

  const subs = [...state.subscriptions].sort((a, b) => (subDue(a) ?? '9999').localeCompare(subDue(b) ?? '9999'))
  const live = subs.filter((s) => s.status === 'active' || s.status === 'trial')
  const monthly = live.reduce((t, s) => t + monthlyEquivalent(s), 0)
  const ex = useMemo(() => expenses(state), [state])
  const inMonth = ex.filter((e) => monthKey(e.date) === month)
  const total = inMonth.reduce((t, e) => t + e.amount, 0)
  const byCat = Object.entries(inMonth.reduce<Record<string, number>>((m, e) => { const k = e.categoryId ?? 'other'; m[k] = (m[k] ?? 0) + e.amount; return m }, {}))
    .map(([k, v]) => { const c = state.categories.find((x) => x.id === k); return { label: c?.name ?? 'Other', value: v, color: c?.color } })
    .sort((a, b) => b.value - a.value)
  const bySource = (['service', 'subscription', 'task'] as const).map((k) => ({ label: k === 'service' ? 'Maintenance' : k === 'subscription' ? 'Subscriptions' : 'Bills & tasks', value: inMonth.filter((e) => e.source === k).reduce((t, e) => t + e.amount, 0) })).filter((r) => r.value)
  const months = Array.from({ length: 6 }, (_, i) => monthKey(addMonths(ref.slice(0, 7) + '-01', -5 + i)))
  const trend = months.map((m) => ({ label: nice(m + '-01').replace(/^1 /, ''), value: ex.filter((e) => monthKey(e.date) === m).reduce((t, e) => t + e.amount, 0) }))
  const upcoming = upcomingObligations(state, 30, ref)

  return (
    <div className="page">
      <div className="toolbar">
        <div className="tabs" role="tablist">
          <button role="tab" aria-selected={view === 'subs'} className={view === 'subs' ? 'tab on' : 'tab'} onClick={() => setView('subs')}>Subscriptions</button>
          <button role="tab" aria-selected={view === 'spend'} className={view === 'spend' ? 'tab on' : 'tab'} onClick={() => setView('spend')}>Spending</button>
        </div>
        <span className="spacer" />
        {view === 'subs' && <button className="btn primary" onClick={() => setEdit({} as Subscription)}>+ Add subscription</button>}
      </div>

      {view === 'subs' ? <>
        <div className="cards">
          <div className="card stat"><span className="stat-n">{money(Math.round(monthly), cur)}</span><span>per month ({live.length} active)</span></div>
          <div className="card stat"><span className="stat-n">{money(Math.round(monthly * 12), cur)}</span><span>per year</span></div>
          <div className="card stat"><span className="stat-n">{subs.filter((s) => s.status === 'trial').length}</span><span>free trials running</span></div>
        </div>
        {subs.length === 0 ? <Empty title="No subscriptions yet"><p>Add streaming, mobile, broadband, gym, insurance premiums or any recurring payment.</p></Empty> : (
          <ul className="list">
            {subs.map((s) => {
              const st = subStatus(s, ref)
              const due = subDue(s)
              return (
                <li key={s.id} className={`row row-${st}`}>
                  <span className="row-icon" aria-hidden>↻</span>
                  <button className="row-main linklike" onClick={() => setEdit(s)}>
                    <span className="row-title">{s.name} <span className="muted">{money(s.amount, cur)} / {unitLabel(s.cycleEvery, s.cycleUnit).replace(/^1 /, '')}</span></span>
                    <span className="row-sub"><CatDot id={s.categoryId} /> {s.status === 'trial' ? `Trial ends ${nice(due)} (${relative(due!, ref)})` : s.status === 'cancelled' ? `Cancelled ${nice(s.cancelledAt)}` : s.status === 'paused' ? 'Paused' : `Renews ${nice(due)} (${relative(due!, ref)})`}{s.paymentLabel ? ` · ${s.paymentLabel}` : ''}</span>
                  </button>
                  {s.status === 'trial' ? <Pill status={st} text="Trial" /> : s.status === 'cancelled' ? <Pill status="none" text="Cancelled" /> : <Pill status={st} />}
                  <span className="row-actions">
                    {(s.status === 'active') && <button className="btn primary sm" onClick={() => { update((d) => { const i = d.subscriptions.findIndex((x) => x.id === s.id); d.subscriptions[i] = renewSub(d.subscriptions[i], ref) }); toast('Payment recorded, next renewal moved') }}>Paid</button>}
                    {s.status !== 'cancelled' && <button className="btn ghost sm" onClick={() => { update((d) => { const x = d.subscriptions.find((y) => y.id === s.id)!; x.status = 'cancelled'; x.cancelledAt = ref }); toast('Marked cancelled') }}>Cancel</button>}
                  </span>
                </li>
              )
            })}
          </ul>
        )}
      </> : <>
        <div className="toolbar">
          <Field label="Month"><input type="month" value={month} onChange={(e) => setMonth(e.target.value || monthKey(ref))} /></Field>
        </div>
        <div className="cards">
          <div className="card stat"><span className="stat-n">{money(total, cur)}</span><span>spent in {nice(month + '-01').replace(/^1 /, '')}</span></div>
          <div className="card stat"><span className="stat-n">{money(upcoming.reduce((t, r) => t + r.amount, 0), cur)}</span><span>due in next 30 days</span></div>
        </div>
        <div className="two-col">
          <div className="card"><h3 className="sub-title">By category</h3>{byCat.length ? <Bars rows={byCat} currency={cur} /> : <p className="muted">No costs recorded this month. Costs come from completed tasks, services and subscription payments.</p>}</div>
          <div className="card"><h3 className="sub-title">By type</h3>{bySource.length ? <Bars rows={bySource} currency={cur} /> : <p className="muted">Nothing yet.</p>}</div>
          <div className="card"><h3 className="sub-title">Last 6 months</h3><Bars rows={trend} currency={cur} /></div>
          <div className="card"><h3 className="sub-title">Upcoming 30 days</h3>
            {upcoming.length ? <ul className="history">{upcoming.map((u, i) => <li key={i}>{nice(u.date)} · {u.label} · {money(u.amount, cur)}</li>)}</ul> : <p className="muted">No renewals due.</p>}
          </div>
        </div>
        <h3 className="sub-title">Entries</h3>
        {inMonth.length ? <table className="table"><thead><tr><th>Date</th><th>What</th><th>Type</th><th>Amount</th></tr></thead>
          <tbody>{inMonth.map((e, i) => <tr key={i}><td>{nice(e.date)}</td><td>{e.label}</td><td>{e.source}</td><td>{money(e.amount, cur)}</td></tr>)}</tbody></table> : <p className="muted">No entries.</p>}
      </>}
      {edit && <SubscriptionForm sub={edit.id ? edit : undefined} onClose={() => setEdit(null)} />}
    </div>
  )
}
