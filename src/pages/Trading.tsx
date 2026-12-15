// Trading journal: open and closed trades, booked and on-paper profit, win rate, month by month.
import { useMemo, useState } from 'react'
import { nice, today } from '../lib/dates'
import { uid } from '../lib/engine'
import { closeTrade, invested, isOpen, tradePnl, tradeReturn, tradeStats } from '../lib/ledger'
import type { Trade, TradeMarket } from '../lib/types'
import { AmountInput, DateInput } from '../inputs'
import { AnimatedNumber, Empty, Field, Modal, ask, money, stagger, useApp } from '../ui'

export const MARKET_LABEL: Record<TradeMarket, string> = { stocks: 'Stocks', fno: 'F&O', crypto: 'Crypto', forex: 'Forex', commodity: 'Commodity', mf: 'Mutual fund', other: 'Other' }
const MARKETS = Object.keys(MARKET_LABEL) as TradeMarket[]

const signed = (n: number, cur: string) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${money(Math.abs(n), cur)}`
const pctText = (r?: number) => (r === undefined || !Number.isFinite(r) ? '' : `${r > 0 ? '+' : r < 0 ? '−' : ''}${Math.abs(r * 100).toFixed(1)}%`)
const qtyText = (n: number) => new Intl.NumberFormat('en-IN', { maximumFractionDigits: 8 }).format(n)
const tone = (n?: number) => (n === undefined ? 'muted' : n > 0 ? 'up' : n < 0 ? 'down' : 'muted')

function TradeForm({ trade, onClose }: { trade?: Trade; onClose: () => void }) {
  const { state, update, toast } = useApp()
  const cur = state.settings.currency
  const [t, setT] = useState<Trade>(trade ?? { id: uid(), symbol: '', market: 'stocks', side: 'long', qty: 0, entryPrice: 0, entryDate: today(), createdAt: today() })
  const [closed, setClosed] = useState(!!trade && !isOpen(trade))
  const set = (p: Partial<Trade>) => setT((x) => ({ ...x, ...p }))
  const ok = !!t.symbol.trim() && t.qty > 0 && t.entryPrice > 0 && (!closed || ((t.exitPrice ?? 0) > 0 && !!t.exitDate && t.exitDate >= t.entryDate))
  const preview = closed && ok ? tradePnl({ ...t }) : undefined
  return (
    <Modal title={trade ? 'Edit trade' : 'New trade'} onClose={onClose}
      footer={<>
        {trade && <button className="btn danger ghost" onClick={async () => {
          if (!(await ask({ title: `Delete this ${trade.symbol} trade?`, ok: 'Delete', danger: true }))) return
          update((d) => { d.trades = d.trades.filter((x) => x.id !== trade.id) }); toast('Trade deleted'); onClose()
        }}>Delete</button>}
        <span className="spacer" /><button className="btn ghost" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={!ok} onClick={() => {
          const out: Trade = { ...t, symbol: t.symbol.trim().toUpperCase(), strategy: t.strategy?.trim() || undefined, notes: t.notes?.trim() || undefined, ...(closed ? { lastPrice: undefined } : { exitPrice: undefined, exitDate: undefined }) }
          update((d) => { d.trades ??= []; const i = d.trades.findIndex((x) => x.id === out.id); if (i >= 0) d.trades[i] = out; else d.trades.unshift(out) })
          toast(trade ? 'Trade saved' : `${out.symbol} added`); onClose()
        }}>Save</button></>}>
      <div className="grid2">
        <Field label="Symbol or name"><input value={t.symbol} onChange={(e) => set({ symbol: e.target.value })} placeholder="e.g. RELIANCE, NIFTY 24500 CE, BTC" autoFocus={!trade} autoCapitalize="characters" /></Field>
        <Field label="Direction">
          <div className="seg" role="group" aria-label="Direction">
            <button aria-pressed={t.side === 'long'} className={t.side === 'long' ? 'seg-btn on' : 'seg-btn'} onClick={() => set({ side: 'long' })}>Buy (long)</button>
            <button aria-pressed={t.side === 'short'} className={t.side === 'short' ? 'seg-btn on' : 'seg-btn'} onClick={() => set({ side: 'short' })}>Sell (short)</button>
          </div>
        </Field>
      </div>
      <div className="chip-row" role="group" aria-label="Market">{MARKETS.map((m) => <button key={m} aria-pressed={t.market === m} className={t.market === m ? 'seg-btn on' : 'seg-btn'} onClick={() => set({ market: m })}>{MARKET_LABEL[m]}</button>)}</div>
      <div className="grid2">
        <Field label="Quantity"><AmountInput label="Quantity" value={t.qty || undefined} onChange={(v) => set({ qty: v ?? 0 })} placeholder="e.g. 10" /></Field>
        <Field label={t.side === 'long' ? 'Buy price' : 'Sell price'}><AmountInput currency={cur} value={t.entryPrice || undefined} onChange={(v) => set({ entryPrice: v ?? 0 })} /></Field>
        <Field label="Date"><DateInput past value={t.entryDate} onChange={(v) => v && set({ entryDate: v })} /></Field>
        <Field label="Charges (optional)" hint="Brokerage, taxes, fees"><AmountInput currency={cur} value={t.fees} onChange={(v) => set({ fees: v })} /></Field>
      </div>
      <label className="check"><input type="checkbox" checked={closed} onChange={(e) => { setClosed(e.target.checked); if (e.target.checked && !t.exitDate) set({ exitDate: today() }) }} /> Already closed</label>
      {closed ? (
        <div className="grid2">
          <Field label={t.side === 'long' ? 'Sell price' : 'Buy back price'}><AmountInput currency={cur} value={t.exitPrice} onChange={(v) => set({ exitPrice: v })} /></Field>
          <Field label="Closed on"><DateInput past min={t.entryDate} value={t.exitDate} onChange={(v) => v && set({ exitDate: v })} /></Field>
        </div>
      ) : (
        <Field label="Price now (optional)" hint="To see profit on paper. Update it any time."><AmountInput currency={cur} value={t.lastPrice} onChange={(v) => set({ lastPrice: v })} /></Field>
      )}
      {preview !== undefined && <p className={`owed-after ${preview > 0 ? 'pos' : preview < 0 ? 'neg' : ''}`}>Profit after charges: {signed(preview, cur)}</p>}
      <div className="grid2">
        <Field label="Setup (optional)"><input value={t.strategy ?? ''} onChange={(e) => set({ strategy: e.target.value })} placeholder="e.g. Breakout, swing" /></Field>
        <Field label="Notes (optional)"><input value={t.notes ?? ''} onChange={(e) => set({ notes: e.target.value })} placeholder="Why you took it, what you learnt" /></Field>
      </div>
    </Modal>
  )
}

function CloseForm({ trade, onClose }: { trade: Trade; onClose: () => void }) {
  const { state, update, toast } = useApp()
  const cur = state.settings.currency
  const [qty, setQty] = useState<number | undefined>(trade.qty)
  const [price, setPrice] = useState<number | undefined>(trade.lastPrice)
  const [date, setDate] = useState(today() < trade.entryDate ? trade.entryDate : today())
  const [fees, setFees] = useState<number | undefined>()
  const ok = !!qty && qty > 0 && qty <= trade.qty && !!price && price > 0
  const res = ok ? closeTrade(trade, qty!, price!, date, fees ?? 0, 'preview') : null
  const pnl = res ? tradePnl(res.closed) : undefined
  return (
    <Modal title={`Close ${trade.symbol}`} onClose={onClose}
      footer={<><span className="spacer" /><button className="btn ghost" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={!ok} onClick={() => {
          const r = closeTrade(trade, qty!, price!, date, fees ?? 0, uid())
          update((d) => {
            const i = d.trades.findIndex((x) => x.id === trade.id)
            if (i < 0) return
            if (r.open) { d.trades[i] = r.open; d.trades.splice(i, 0, r.closed) } else d.trades[i] = r.closed
          })
          toast(`${trade.symbol} closed: ${signed(tradePnl(r.closed) ?? 0, cur)}`); onClose()
        }}>Close trade</button></>}>
      <div className="grid2">
        <Field label={`Quantity (of ${qtyText(trade.qty)})`}><AmountInput label="Quantity to close" value={qty} onChange={setQty} /></Field>
        <Field label={trade.side === 'long' ? 'Sell price' : 'Buy back price'}><AmountInput currency={cur} value={price} onChange={setPrice} autoFocus /></Field>
        <Field label="Date"><DateInput past min={trade.entryDate} value={date} onChange={(v) => v && setDate(v)} /></Field>
        <Field label="Exit charges (optional)"><AmountInput currency={cur} value={fees} onChange={setFees} /></Field>
      </div>
      {qty !== undefined && qty > trade.qty && <p className="warn-text small">You hold {qtyText(trade.qty)}.</p>}
      {res?.open && <p className="hint">Closes part of the trade: {qtyText(res.open.qty)} stays open.</p>}
      {pnl !== undefined && <p className={`owed-after ${pnl > 0 ? 'pos' : pnl < 0 ? 'neg' : ''}`}>Profit after charges: {signed(pnl, cur)} ({pctText(tradeReturn(res!.closed))})</p>}
    </Modal>
  )
}

function PriceForm({ trade, onClose }: { trade: Trade; onClose: () => void }) {
  const { state, update, toast } = useApp()
  const cur = state.settings.currency
  const [price, setPrice] = useState<number | undefined>(trade.lastPrice)
  const pnl = price ? tradePnl({ ...trade, lastPrice: price }) : undefined
  const save = () => { if (!price) return; update((d) => { const x = d.trades.find((v) => v.id === trade.id); if (x) x.lastPrice = price }); toast('Price updated'); onClose() }
  return (
    <Modal title={`${trade.symbol} price now`} onClose={onClose}
      footer={<><span className="spacer" /><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!price} onClick={save}>Save</button></>}>
      <Field label="Price now"><AmountInput big autoFocus currency={cur} value={price} onChange={setPrice} onEnter={save} /></Field>
      {pnl !== undefined && <p className={`owed-after ${pnl > 0 ? 'pos' : pnl < 0 ? 'neg' : ''}`}>On paper: {signed(pnl, cur)} ({pctText(tradeReturn({ ...trade, lastPrice: price }))})</p>}
    </Modal>
  )
}

/** Profit or loss per month: bars up from zero for profit, down for loss. */
function MonthBars({ data, cur }: { data: { month: string; pnl: number }[]; cur: string }) {
  const rows = data.slice(-12)
  const max = Math.max(1, ...rows.map((r) => Math.abs(r.pnl)))
  const label = (m: string) => new Date(m + '-15').toLocaleDateString('en-IN', { month: 'short' })
  return (
    <div className="pnl-bars" role="img" aria-label={`Profit by month: ${rows.map((r) => `${label(r.month)} ${signed(r.pnl, cur)}`).join(', ')}`}>
      {rows.map((r) => (
        <div key={r.month} className="pnl-col" title={`${new Date(r.month + '-15').toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}: ${signed(r.pnl, cur)}`}>
          <span className="pnl-half up">{r.pnl > 0 && <i style={{ height: `${(r.pnl / max) * 100}%` }} />}</span>
          <span className="pnl-half down">{r.pnl < 0 && <i style={{ height: `${(-r.pnl / max) * 100}%` }} />}</span>
          <span className="pnl-label">{label(r.month)}</span>
        </div>
      ))}
    </div>
  )
}

type Filter = 'open' | 'closed' | 'all'

export function TradingView({ adding, setAdding }: { adding: boolean; setAdding: (v: boolean) => void }) {
  const { state, focus } = useApp()
  const cur = state.settings.currency
  const trades = state.trades ?? []
  const s = useMemo(() => tradeStats(trades), [trades])
  const [filter, setFilter] = useState<Filter>(() => (trades.some(isOpen) ? 'open' : 'all'))
  const [edit, setEdit] = useState<Trade | null>(() => trades.find((t) => t.id === focus) ?? null)
  const [closing, setClosing] = useState<Trade | null>(null)
  const [pricing, setPricing] = useState<Trade | null>(null)
  const list = trades
    .filter((t) => (filter === 'all' ? true : filter === 'open' ? isOpen(t) : !isOpen(t)))
    .sort((a, b) => ((isOpen(a) ? a.entryDate : a.exitDate ?? a.entryDate) < (isOpen(b) ? b.entryDate : b.exitDate ?? b.entryDate) ? 1 : -1))
  if (trades.length === 0) return (
    <>
      <Empty title="No trades yet">
        <p>Keep a journal of your trades in stocks, F&O, crypto or anything else. Add the buy, then close it when you sell. You will see your booked profit, profit on paper, win rate and each month's result.</p>
        <p><button className="btn primary" onClick={() => setAdding(true)}>Add a trade</button></p>
      </Empty>
      {adding && <TradeForm onClose={() => setAdding(false)} />}
    </>
  )
  return (
    <>
      <div className="cards">
        <div className={`card stat enter ${s.realized > 0 ? 'tint-ok' : s.realized < 0 ? 'tint-bad' : ''}`} style={stagger(0)}><span className="stat-label">Booked profit</span><span className={`stat-n ${s.realized < 0 ? 'neg' : ''}`}><AnimatedNumber value={s.realized} format={(n) => signed(n, cur)} /></span><small className="muted">{s.closedCount} closed trade{s.closedCount === 1 ? '' : 's'}</small></div>
        <div className="card stat enter" style={stagger(1)}><span className="stat-label">On paper</span><span className={`stat-n ${tone(s.unrealized)}`}>{signed(s.unrealized, cur)}</span><small className="muted">{s.openCount} open, {money(s.openInvested, cur)} in{s.unpriced ? ` · ${s.unpriced} without a price` : ''}</small></div>
        <div className="card stat enter" style={stagger(2)}><span className="stat-label">Win rate</span><span className="stat-n">{s.closedCount ? `${Math.round(s.winRate * 100)}%` : '—'}</span><small className="muted">{s.wins} won, {s.losses} lost</small></div>
        <div className="card stat enter" style={stagger(3)}><span className="stat-label">Charges paid</span><span className="stat-n">{money(s.fees, cur)}</span></div>
      </div>
      {s.closedCount > 0 && (
        <div className="two-col">
          <div className="card enter" style={stagger(4)}>
            <h3 className="sub-title">Booked profit by month</h3>
            <MonthBars data={s.byMonth} cur={cur} />
          </div>
          <div className="card enter" style={stagger(5)}>
            <h3 className="sub-title">How you trade</h3>
            <ul className="mini-list two">
              <li><span>Average win</span><b className="up">{signed(s.avgWin, cur)}</b></li>
              <li><span>Average loss</span><b className="down">{signed(s.avgLoss, cur)}</b></li>
              <li><span>Best trade</span><b className={tone(s.best)}>{signed(s.best, cur)}</b></li>
              <li><span>Worst trade</span><b className={tone(s.worst)}>{signed(s.worst, cur)}</b></li>
              <li><span>Profit factor <small className="muted">(won ÷ lost)</small></span><b>{s.profitFactor === Infinity ? 'No losses' : s.profitFactor.toFixed(2)}</b></li>
            </ul>
            {s.bySymbol.length > 1 && <>
              <h3 className="sub-title">By symbol</h3>
              <ul className="mini-list two">{[...s.bySymbol.slice(0, 3), ...s.bySymbol.slice(3).slice(-2)].map((r) => <li key={r.symbol}><span>{r.symbol} <small className="muted">{r.trades} trade{r.trades === 1 ? '' : 's'}</small></span><b className={tone(r.pnl)}>{signed(r.pnl, cur)}</b></li>)}</ul>
            </>}
          </div>
        </div>
      )}
      <div className="seg trade-filter" role="tablist" aria-label="Show">
        {(['open', 'closed', 'all'] as Filter[]).map((f) => <button key={f} role="tab" aria-selected={filter === f} className={filter === f ? 'seg-btn on' : 'seg-btn'} onClick={() => setFilter(f)}>{f === 'open' ? `Open (${s.openCount})` : f === 'closed' ? `Closed (${s.closedCount})` : 'All'}</button>)}
      </div>
      {list.length === 0 ? <p className="muted">{filter === 'open' ? 'No open trades.' : 'No closed trades yet.'}</p> : (
        <ul className="list">
          {list.map((t, k) => {
            const open = isOpen(t)
            const pnl = tradePnl(t)
            return (
              <li key={t.id} className={`row trade-row ${pnl === undefined ? '' : pnl > 0 ? 'row-ok' : pnl < 0 ? 'row-overdue' : ''} enter`} style={stagger(k)}>
                <button className="row-main linklike" onClick={() => setEdit(t)}>
                  <span className="row-title">{t.symbol} <span className={`side-tag ${t.side}`}>{t.side === 'long' ? 'Buy' : 'Sell'}</span>{open && <span className="side-tag open">Open</span>}</span>
                  <span className="row-sub">{MARKET_LABEL[t.market]} · {qtyText(t.qty)} at {money(t.entryPrice, cur)} on {nice(t.entryDate)}{open ? (t.lastPrice ? ` · now ${money(t.lastPrice, cur)}` : '') : ` · out at ${money(t.exitPrice, cur)} on ${nice(t.exitDate)}`}{t.strategy ? ` · ${t.strategy}` : ''}</span>
                </button>
                <span className="trade-pnl">
                  <b className={tone(pnl)}>{pnl === undefined ? money(invested(t), cur) : signed(pnl, cur)}</b>
                  <small className="muted">{pnl === undefined ? 'invested' : pctText(tradeReturn(t))}</small>
                </span>
                {open && <span className="row-actions">
                  <button className="btn ghost sm" onClick={() => setPricing(t)}>Price</button>
                  <button className="btn primary sm" onClick={() => setClosing(t)}>Close</button>
                </span>}
              </li>
            )
          })}
        </ul>
      )}
      <p className="hint">Prices are what you type in; Remember does not fetch live prices. Profit is after the charges you enter.</p>
      {(adding || edit) && <TradeForm trade={edit ?? undefined} onClose={() => { setAdding(false); setEdit(null) }} />}
      {closing && <CloseForm trade={closing} onClose={() => setClosing(null)} />}
      {pricing && <PriceForm trade={pricing} onClose={() => setPricing(null)} />}
    </>
  )
}
