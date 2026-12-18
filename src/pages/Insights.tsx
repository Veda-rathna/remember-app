// A1: Insights. A look back over a week, month or year, with the change from the period before.
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { areaBalance } from '../lib/balance'
import { today } from '../lib/dates'
import { compare, insights, periodRange, prevRange, type PeriodKind, type TrendPoint } from '../lib/insights'
import type { Task } from '../lib/types'
import { LineIcon, useApp } from '../ui'
import './insights.css'
import './report.css'

const TaskForm = lazy(() => import('./Tasks').then((m) => ({ default: m.TaskForm })))

const KINDS: [PeriodKind, string][] = [['week', 'Week'], ['month', 'Month'], ['year', 'Year']]
const hours = (min: number) => (min >= 600 ? `${Math.round(min / 60)} h` : min >= 60 ? `${Math.round(min / 6) / 10} h` : `${min} min`)
const pc = (x: number) => `${Math.round(x * 100)}%`

function Delta({ n, unit = '', goodUp = true }: { n: number | undefined; unit?: string; goodUp?: boolean }) {
  if (n === undefined) return <span className="ins-delta">&nbsp;</span>
  if (n === 0) return <span className="ins-delta">Same as before</span>
  const good = (n > 0) === goodUp
  return <span className={`ins-delta ${good ? 'up' : 'down'}`}>{n > 0 ? '+' : '-'}{Math.abs(n)}{unit} vs before</span>
}

function Trend({ points }: { points: TrendPoint[] }) {
  const box = useRef<HTMLDivElement>(null)
  const [W, setW] = useState(320)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const set = () => setW(Math.max(200, Math.round(el.clientWidth)))
    set()
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(set)
    ro?.observe(el)
    return () => ro?.disconnect()
  }, [])
  const H = 140, L = 26, R = 10, B = 22, T = 10
  const maxDone = Math.max(1, ...points.map((p) => p.done))
  const x = (i: number) => L + (points.length === 1 ? (W - L - R) / 2 : (i * (W - L - R - 8)) / (points.length - 1)) + (points.length === 1 ? 0 : 4)
  const yD = (v: number) => T + (1 - v / maxDone) * (H - T - B)
  const yH = (v: number) => T + (1 - v) * (H - T - B)
  const line = (f: (p: TrendPoint) => number) => points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${f(p).toFixed(1)}`).join(' ')
  const step = Math.ceil(points.length / Math.max(2, Math.floor((W - L) / 56)))
  return (
    <div ref={box} className="ins-chart">
      <svg className="ins-svg" width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Tasks done and habit rate over the period">
        <line className="ins-grid" x1={L} x2={W - R} y1={yD(0)} y2={yD(0)} />
        <line className="ins-grid" x1={L} x2={W - R} y1={yD(maxDone)} y2={yD(maxDone)} />
        <text className="ins-axis" x={L - 6} y={yD(maxDone) + 4} textAnchor="end">{maxDone}</text>
        <text className="ins-axis" x={L - 6} y={yD(0) + 4} textAnchor="end">0</text>
        <path className="ins-l2" d={line((p) => yH(p.habitRate))} />
        <path className="ins-l1" d={line((p) => yD(p.done))} />
        {points.map((p, i) => <circle key={i} className="ins-dot" cx={x(i)} cy={yD(p.done)} r={3} />)}
        {points.map((p, i) => i % step === 0 && <text key={i} className="ins-axis" x={x(i)} y={H - 5} textAnchor="middle">{p.label}</text>)}
      </svg>
    </div>
  )
}

export default function Insights({ onBalance }: { onBalance?: () => void }) {
  const { state, toast } = useApp()
  const [busy, setBusy] = useState(false)
  const ref = today()
  const [kind, setKind] = useState<PeriodKind>('week')
  const [offset, setOffset] = useState(0)
  const [edit, setEdit] = useState<Task | null>(null)
  const range = periodRange(kind, ref, offset)
  const prev = prevRange(kind, ref, offset)
  const cur = useMemo(() => insights(state, range.from, range.to, ref), [state, range.from, range.to, ref])
  const before = useMemo(() => insights(state, prev.from, prev.to, ref), [state, prev.from, prev.to, ref])
  const d = compare(cur, before)
  const bal = useMemo(() => areaBalance(state, ref).filter((b) => b.score !== null).sort((a, b) => (a.score ?? 0) - (b.score ?? 0)), [state, ref])
  const t = cur.tasks
  const quiet = t.done === 0 && cur.focusMin === 0 && cur.habits.planned === 0 && cur.routines.planned === 0 && t.postponed === 0
  const maxArea = Math.max(1, ...cur.timeByArea.map((r) => r.minutes))
  const est = cur.estimates
  const hasTrend = cur.trend.some((p) => p.done > 0 || p.habitRate > 0)
  const cmp = before.tasks.done > 0 || before.focusMin > 0 || before.habits.planned > 0
  const download = async () => {
    if (kind === 'week' || busy) return
    setBusy(true)
    try {
      const { buildPdf, saveBlob } = await import('../lib/exportFiles')
      const { blob, file } = await buildPdf(state, 'insights', { period: kind, key: range.from.slice(0, kind === 'month' ? 7 : 4) })
      saveBlob(blob, file)
    } catch { toast('Could not make the PDF. Try again.') }
    setBusy(false)
  }
  const tile = (label: string, value: string, delta?: React.ReactNode) => (
    <div className="stat ins-tile"><span className="stat-label">{label}</span><span className="ins-n">{value}</span>{delta}</div>
  )
  return (
    <>
      <div className="ins-top">
        <div className="tabs ins-seg" role="tablist" aria-label="Period">
          {KINDS.map(([k, l]) => <button key={k} role="tab" aria-selected={kind === k} className={kind === k ? 'tab on' : 'tab'} onClick={() => { setKind(k); setOffset(0) }}>{l}</button>)}
        </div>
        <div className="ins-nav">
          <button className="icon-btn" aria-label={`Previous ${kind}`} onClick={() => setOffset(offset - 1)}><LineIcon name="chevLeft" size={20} /></button>
          <span className="ins-label">{range.label}</span>
          <button className="icon-btn" aria-label={`Next ${kind}`} disabled={offset >= 0} onClick={() => setOffset(offset + 1)}><LineIcon name="chevRight" size={20} /></button>
        </div>
      </div>

      {kind !== 'week' && (
        <div className="rep-dl"><button className="btn ghost sm" disabled={busy} onClick={download}><LineIcon name="download" size={18} /> {busy ? 'Making PDF' : 'Download PDF'}</button></div>
      )}

      <div className="ins-tiles stat-card">
        {tile('Tasks done', String(t.done), <Delta n={cmp ? d.done : undefined} />)}
        {tile('On time', t.done ? pc(t.onTime / t.done) : 'No data', <Delta n={cmp && t.done && before.tasks.done ? d.onTimePct : undefined} unit=" pts" />)}
        {tile('Postponed', String(t.postponed), <Delta n={cmp ? d.postponed : undefined} goodUp={false} />)}
        {tile('Habit consistency', cur.habits.planned ? pc(cur.habits.rate) : 'No data', <Delta n={cmp && cur.habits.planned && before.habits.planned ? d.habitPct : undefined} unit=" pts" />)}
        {tile('Goals reached', String(cur.goals.reached), <Delta n={cmp ? d.goalsReached : undefined} />)}
        {tile('Focus time', hours(cur.focusMin), <Delta n={cmp && (cur.focusMin || before.focusMin) ? Math.round(d.focusMin / 6) / 10 : undefined} unit=" h" />)}
      </div>

      {quiet && <p className="ins-empty">Nothing recorded for this period yet.</p>}

      <div className="card ins-block">
        <h3>Time by area</h3>
        {cur.timeByArea.length === 0 ? <p className="ins-empty">No focus time or timed tasks in this period.</p> : (
          <ul className="ins-bars">{cur.timeByArea.map((r) => (
            <li key={r.areaId ?? 'none'}>
              <div className="ins-bar-top"><span>{r.name}</span><span>{hours(r.minutes)}</span></div>
              <div className="ins-track"><span className="ins-fill" style={{ width: `${(r.minutes / maxArea) * 100}%`, background: r.color }} /></div>
            </li>
          ))}</ul>
        )}
      </div>

      <div className="card ins-block">
        <h3>Trend</h3>
        {!hasTrend ? <p className="ins-empty">Nothing to chart in this period.</p> : (
          <>
            <Trend points={cur.trend} />
            <div className="ins-legend"><span><i />Tasks done</span><span><i className="thin" />Habit rate</span></div>
          </>
        )}
      </div>

      <div className="card ins-block">
        <h3>Routines</h3>
        {cur.routines.planned === 0 && cur.habits.planned === 0 ? <p className="ins-empty">No repeating tasks or habits in this period.</p> : (
          <ul className="ins-bars">
            {([['Repeating tasks', cur.routines], ['Habits', cur.habits]] as const).filter(([, v]) => v.planned > 0).map(([name, v]) => (
              <li key={name}>
                <div className="ins-bar-top"><span>{name}</span><span>{pc(v.rate)} ({v.done} of {v.planned})</span></div>
                <div className="ins-track"><span className="ins-fill" style={{ width: pc(v.rate) }} /></div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="card ins-block">
        <h3>Estimates</h3>
        {est.count >= 5 ? <p className="ins-empty" style={{ color: 'inherit' }}>You take about <b>{est.ratio}x</b> your estimate (from {est.count} tasks).</p>
          : <p className="ins-empty">Not enough timed tasks yet to compare estimates ({est.count} so far, 5 needed).</p>}
      </div>

      <div className="card ins-block">
        <h3>Most postponed</h3>
        {cur.mostPostponed.length === 0 ? <p className="ins-empty">Nothing was postponed in this period.</p> : (
          <ul className="ins-rows">{cur.mostPostponed.map((m) => (
            <li key={m.taskId} className="ins-row">
              <span className="ins-row-t">{m.title}</span>
              <span className="ins-row-n">{m.count}x</span>
              <button className="btn ghost sm" onClick={() => { const x = state.tasks.find((y) => y.id === m.taskId); if (x) setEdit(x) }}>Open</button>
            </li>
          ))}</ul>
        )}
      </div>

      <div className="card ins-block">
        <h3>Life balance</h3>
        {bal.length === 0 ? <p className="ins-empty">No life areas with anything planned yet.</p> : (
          <ul className="ins-rows">{bal.map((b) => (
            <li key={b.id} className="ins-bal">
              <span className="ins-row-t"><span className="ins-dotc" style={{ background: b.color, display: 'inline-block', marginRight: 6 }} />{b.name}</span>
              <span className="ins-track"><span className="ins-fill" style={{ width: `${b.score}%`, background: b.color }} /></span>
              <b>{b.score}</b>
            </li>
          ))}</ul>
        )}
        {onBalance && <div className="ins-foot"><button className="btn ghost sm" onClick={onBalance}>Open Balance</button></div>}
      </div>
      {edit && <Suspense fallback={null}><TaskForm task={edit} onClose={() => setEdit(null)} /></Suspense>}
    </>
  )
}
