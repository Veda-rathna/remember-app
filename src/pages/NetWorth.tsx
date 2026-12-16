// Net worth: what you own and owe, with a month-by-month line.
import { useMemo, useState } from 'react'
import { nice, today } from '../lib/dates'
import { uid } from '../lib/engine'
import { isEstimated, monthlySeries, netWorth, prevMonth, type NetRow } from '../lib/networth'
import type { Account, AccountKind, Asset } from '../lib/types'
import { AmountInput, DateInput, Select } from '../inputs'
import { Empty, Field, LineIcon, Modal, ask, money, useApp } from '../ui'
import './NetWorth.css'

export const KIND_LABEL: Record<AccountKind, string> = { bank: 'Bank account', cash: 'Cash', fd: 'Fixed deposit', ppf: 'PPF / EPF', gold: 'Gold', loan: 'Loan', card: 'Credit card', other: 'Other' }
const KINDS = Object.keys(KIND_LABEL) as AccountKind[]
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const monthName = (id: string) => MONTHS[Number(id.slice(5, 7)) - 1]

function AccountForm({ account, onClose }: { account?: Account; onClose: () => void }) {
  const { state, update, toast } = useApp()
  const [a, setA] = useState<Account>(account ?? { id: uid(), name: '', kind: 'bank', balance: 0, asOf: today(), liability: false, createdAt: today() })
  const set = (p: Partial<Account>) => setA((x) => ({ ...x, ...p }))
  const ok = a.name.trim().length > 0
  return (
    <Modal title={account ? 'Edit account' : 'New account'} onClose={onClose}
      footer={<>
        {account && <button className="btn danger ghost" onClick={async () => {
          if (!(await ask({ title: 'Delete this account?', body: 'Past months in the chart are kept.', ok: 'Delete', danger: true }))) return
          update((d) => { d.accounts = d.accounts.filter((x) => x.id !== a.id); for (const g of d.savingsGoals) if (g.accountId === a.id) g.accountId = undefined })
          onClose()
        }}>Delete</button>}
        {account && <button className="btn ghost" onClick={() => { update((d) => { const x = d.accounts.find((y) => y.id === a.id); if (x) x.archived = true }); toast('Account archived'); onClose() }}>Archive</button>}
        <span className="spacer" /><button className="btn ghost" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={!ok} onClick={() => {
          const out = { ...a, name: a.name.trim() }
          update((d) => { const i = d.accounts.findIndex((x) => x.id === out.id); if (i >= 0) d.accounts[i] = out; else d.accounts.push(out) })
          toast('Account saved'); onClose()
        }}>Save</button></>}>
      <Field label="Name"><input value={a.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Salary account, home loan" autoFocus={!account} /></Field>
      <div className="grid2">
        <Field label="Kind"><Select value={a.kind} onChange={(e) => { const k = e.target.value as AccountKind; set({ kind: k, liability: account ? a.liability : k === 'loan' || k === 'card' }) }}>
          {KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
        </Select></Field>
        <Field label={a.liability ? 'Amount owed' : 'Balance'}><AmountInput currency={state.settings.currency} value={a.balance || undefined} onChange={(v) => set({ balance: v ?? 0 })} /></Field>
        <Field label="As of"><DateInput past value={a.asOf} max={today()} onChange={(v) => v && set({ asOf: v })} /></Field>
      </div>
      <label className="check"><input type="checkbox" checked={a.liability} onChange={(e) => set({ liability: e.target.checked })} /> This is money I owe</label>
    </Modal>
  )
}

function UpdateModal({ account, onClose }: { account: Account; onClose: () => void }) {
  const { state, update, toast } = useApp()
  const [bal, setBal] = useState<number | undefined>(account.balance)
  const [date, setDate] = useState(today())
  return (
    <Modal title={`Update ${account.name}`} onClose={onClose}
      footer={<><span className="spacer" /><button className="btn ghost" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={bal === undefined} onClick={() => {
          update((d) => { const x = d.accounts.find((y) => y.id === account.id); if (x) { x.balance = bal ?? 0; x.asOf = date } })
          toast('Balance updated'); onClose()
        }}>Save</button></>}>
      <div className="grid2">
        <Field label={account.liability ? 'Amount owed' : 'Balance'}><AmountInput autoFocus currency={state.settings.currency} value={bal} onChange={setBal} /></Field>
        <Field label="As of"><DateInput past value={date} max={today()} onChange={(v) => v && setDate(v)} /></Field>
      </div>
    </Modal>
  )
}

function AssetValueModal({ asset, onClose }: { asset: Asset; onClose: () => void }) {
  const { state, update, toast } = useApp()
  const [v, setV] = useState<number | undefined>(asset.currentValue)
  return (
    <Modal title={`Value of ${asset.name}`} onClose={onClose}
      footer={<><span className="spacer" /><button className="btn ghost" onClick={onClose}>Cancel</button>
        <button className="btn primary" onClick={() => {
          update((d) => { const x = d.assets.find((y) => y.id === asset.id); if (x) { x.currentValue = v; x.valueAsOf = v === undefined ? undefined : today() } })
          toast('Value saved'); onClose()
        }}>Save</button></>}>
      <Field label="Current value" hint="Leave empty to estimate from the price you paid"><AmountInput autoFocus currency={state.settings.currency} value={v} onChange={setV} /></Field>
    </Modal>
  )
}

function OlderFigure({ onClose }: { onClose: () => void }) {
  const { state, update, toast } = useApp()
  const now = today()
  const last = prevMonth(now)
  const [m, setM] = useState(Number(last.slice(5, 7)))
  const [y, setY] = useState(Number(last.slice(0, 4)))
  const [amt, setAmt] = useState<number | undefined>()
  const year = Number(now.slice(0, 4))
  const id = `${y}-${String(m).padStart(2, '0')}`
  return (
    <Modal title="Add an older figure" onClose={onClose}
      footer={<><span className="spacer" /><button className="btn ghost" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={amt === undefined || id >= now.slice(0, 7)} onClick={async () => {
          const have = state.netWorthSnaps.find((s) => s.id === id)
          if (have && !have.manual && !(await ask({ title: `Replace ${FULL[m - 1]} ${y}?`, body: 'Remember saved a figure for that month on its own.', ok: 'Replace' }))) return
          const v = amt ?? 0
          update((d) => {
            const snap = { id, date: `${id}-01`, total: v, assets: Math.max(0, v), liabilities: Math.max(0, -v), parts: {}, manual: true }
            const i = d.netWorthSnaps.findIndex((s) => s.id === id)
            if (i >= 0) d.netWorthSnaps[i] = snap; else d.netWorthSnaps.push(snap)
          })
          toast('Figure saved'); onClose()
        }}>Save</button></>}>
      <p className="hint">What you owned minus what you owed at the end of that month, as best you remember.</p>
      <div className="grid2">
        <Field label="Month"><Select value={m} onChange={(e) => setM(Number(e.target.value))}>{FULL.map((n, i) => <option key={n} value={i + 1}>{n}</option>)}</Select></Field>
        <Field label="Year"><Select value={y} onChange={(e) => setY(Number(e.target.value))}>{Array.from({ length: 10 }, (_, i) => year - i).map((n) => <option key={n} value={n}>{n}</option>)}</Select></Field>
      </div>
      <Field label="Net worth"><AmountInput currency={state.settings.currency} value={amt} onChange={setAmt} /></Field>
      {id >= now.slice(0, 7) && <p className="hint">Pick a month before this one.</p>}
    </Modal>
  )
}

function Chart({ points, cur }: { points: { month: string; total: number; live?: boolean }[]; cur: string }) {
  const W = 640, H = 180, L = 8, R = 28, T = 14, B = 26
  const vals = points.map((p) => p.total)
  let lo = Math.min(...vals), hi = Math.max(...vals)
  if (hi === lo) { hi += 1; lo -= 1 }
  const pad = (hi - lo) * 0.1
  lo -= pad; hi += pad
  const x = (i: number) => L + (i * (W - L - R)) / (points.length - 1)
  const y = (v: number) => T + ((hi - v) / (hi - lo)) * (H - T - B)
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.total).toFixed(1)}`).join(' ')
  const grid = [0, 1, 2, 3].map((k) => T + (k * (H - T - B)) / 3)
  const every = Math.ceil(points.length / 8)
  const lastI = points.length - 1
  const desc = `Net worth by month, from ${money(points[0].total, cur)} in ${points[0].month} to ${money(points[lastI].total, cur)} now`
  return (
    <svg className="nw-chart" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" role="img" aria-label={desc}>
      {grid.map((g) => <line key={g} x1={L} x2={W - R} y1={g} y2={g} className="nw-grid" />)}
      <path d={line} className="nw-line" />
      {points.map((p, i) => <circle key={p.month} cx={x(i)} cy={y(p.total)} r={i === lastI ? 4 : 2} className={i === lastI ? 'nw-dot now' : 'nw-dot'} />)}
      {points.map((p, i) => {
        const jan = p.month.endsWith('-01')
        const show = i === lastI || ((lastI - i) % every === 0 && lastI - i >= every)
        if (!show) return null
        const label = i === lastI ? 'Now' : jan ? `${monthName(p.month)} ${p.month.slice(2, 4)}` : monthName(p.month)
        return <text key={p.month} x={Math.min(x(i), W - 14)} y={H - 8} textAnchor="middle" className={i === lastI ? 'nw-lbl now' : 'nw-lbl'}>{label}</text>
      })}
    </svg>
  )
}

export default function NetWorthView({ adding, setAdding }: { adding: boolean; setAdding: (v: boolean) => void }) {
  const { state } = useApp()
  const cur = state.settings.currency
  const ref = today()
  const nw = useMemo(() => netWorth(state, ref), [state, ref])
  const series = useMemo(() => monthlySeries(state, ref, 24), [state, ref])
  const [edit, setEdit] = useState<Account | null>(null)
  const [upd, setUpd] = useState<Account | null>(null)
  const [val, setVal] = useState<Asset | null>(null)
  const [older, setOlder] = useState(false)
  const f = (n: number) => money(n, cur)
  const empty = nw.rows.length === 0
  const prev = series.length >= 2 ? series[series.length - 2] : null
  const diff = prev ? Math.round(nw.total - prev.total) : 0
  const dep = state.settings.netWorthDepreciation !== false
  const accountsRows = nw.rows.filter((r) => r.ref?.type === 'account' && r.kind === 'own')
  const loanRows = nw.rows.filter((r) => r.ref?.type === 'account' && r.kind === 'owe')
  const assetRows = nw.rows.filter((r) => r.ref?.type === 'asset')
  const other = (k: string) => nw.rows.find((r) => r.key === k)
  const acct = (r: NetRow) => state.accounts.find((a) => a.id === r.key)

  const accountRow = (r: NetRow) => {
    const a = acct(r)
    if (!a) return null
    return (
      <li key={r.key} className="nw-row">
        <button className="nw-main" onClick={() => setEdit(a)}>
          <span className="nw-name">{a.name}</span>
          <span className="muted small">{KIND_LABEL[a.kind]} · as of {nice(a.asOf, true)}</span>
        </button>
        {r.stale && <span className="nw-stale small">Update?</span>}
        <b>{f(a.balance)}</b>
        <button className="btn ghost sm" onClick={() => setUpd(a)}>Update</button>
      </li>
    )
  }
  const plainRow = (r: NetRow | undefined, note?: string) => r && (
    <li key={r.key} className="nw-row"><span className="nw-main static"><span className="nw-name">{r.label}</span>{note && <span className="muted small">{note}</span>}</span><b>{f(r.amount)}</b></li>
  )

  if (empty && !older) {
    return (
      <>
        <Empty title="See what you own and owe"><p>Add your bank balance, cash and any loans. Remember adds your savings, trades, money owed and assets, and tracks the total each month.</p><button className="btn primary" onClick={() => setAdding(true)}>New account</button></Empty>
        {adding && <AccountForm onClose={() => setAdding(false)} />}
      </>
    )
  }
  return (
    <div className="nw">
      <div className="card nw-top">
        <span className="stat-label">Net worth</span>
        <span className="nw-total">{f(nw.total)}</span>
        <span className="muted">Owned {f(nw.assets)} · Owed {f(nw.liabilities)}</span>
        {prev && <span className="small muted">{diff >= 0 ? '+' : '−'}{f(Math.abs(diff))} since {monthName(prev.month)}</span>}
        {series.length >= 2
          ? <Chart points={series} cur={cur} />
          : <p className="muted small">Your history starts this month. Remember saves your net worth at the start of each month.</p>}
        <button className="linklike small" onClick={() => setOlder(true)}>Add an older figure</button>
      </div>

      <h2 className="sub-title">Accounts</h2>
      {accountsRows.length ? <ul className="nw-list card">{accountsRows.map(accountRow)}</ul> : <p className="muted small">No accounts yet.</p>}
      <button className="btn ghost" onClick={() => setAdding(true)}><LineIcon name="plus" size={16} /> New account</button>

      {loanRows.length > 0 && <><h2 className="sub-title">Loans and cards</h2><ul className="nw-list card">{loanRows.map(accountRow)}</ul></>}

      {(other('savings') || other('trading') || other('owedToYou') || other('youOwe')) && <>
        <h2 className="sub-title">From the rest of Remember</h2>
        <ul className="nw-list card">
          {plainRow(other('savings'), 'Savings goals not kept in an account')}
          {plainRow(other('trading'), 'Open trades at the last price')}
          {plainRow(other('owedToYou'))}
          {plainRow(other('youOwe'))}
        </ul>
      </>}

      {assetRows.length > 0 && <>
        <h2 className="sub-title">Assets</h2>
        <ul className="nw-list card">{assetRows.map((r) => {
          const a = state.assets.find((x) => x.id === r.key)
          if (!a) return null
          return (
            <li key={r.key} className="nw-row">
              <button className="nw-main" onClick={() => setVal(a)}>
                <span className="nw-name">{a.name}</span>
                <span className="muted small">{isEstimated(a, dep) ? 'Estimated' : a.currentValue !== undefined ? `Value as of ${nice(a.valueAsOf ?? ref, true)}` : 'Price paid'}</span>
              </button>
              <b>{f(r.amount)}</b>
            </li>
          )
        })}</ul>
      </>}

      {adding && <AccountForm onClose={() => setAdding(false)} />}
      {edit && <AccountForm account={edit} onClose={() => setEdit(null)} />}
      {upd && <UpdateModal account={upd} onClose={() => setUpd(null)} />}
      {val && <AssetValueModal asset={val} onClose={() => setVal(null)} />}
      {older && <OlderFigure onClose={() => setOlder(false)} />}
    </div>
  )
}
