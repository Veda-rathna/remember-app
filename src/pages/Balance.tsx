// L2: life balance. One row per life area: how much attention it got in the last 30 days.
import { useMemo, useState } from 'react'
import { areaBalance } from '../lib/balance'
import { today } from '../lib/dates'
import { LineIcon, useApp } from '../ui'
import './balance.css'

const ago = (n: number) => (n === 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`)

export default function Balance() {
  const { state, go } = useApp()
  const ref = today()
  const rows = useMemo(() => areaBalance(state, ref).sort((a, b) => Number(b.neglected) - Number(a.neglected) || (a.score ?? -1) - (b.score ?? -1) || a.name.localeCompare(b.name)), [state, ref])
  const [how, setHow] = useState(false)
  const [showIdle, setShowIdle] = useState(false)
  const idle = rows.filter((r) => r.score === null && r.daysSince === undefined)
  const active = rows.filter((r) => !idle.includes(r))
  const row = (r: (typeof rows)[number]) => (
    <button className="bal-row" onClick={() => go('tasks', 'area:' + r.id)}>
              <span className="bal-top">
                <span className="bal-dot" style={{ background: r.color }} />
                <span className="bal-name">{r.name}</span>
                {r.neglected && <span className="bal-pill">Neglected</span>}
                {r.score === null ? <span className="bal-score none">Nothing planned</span> : <span className="bal-score">{r.score}</span>}
              </span>
              <span className="bal-bar" role="img" aria-label={r.score === null ? 'No score' : `Score ${r.score} of 100`}><span style={{ width: `${r.score ?? 0}%`, background: r.color }} /></span>
              <span className="bal-last">{r.daysSince === undefined ? 'No activity yet' : `Last activity ${ago(r.daysSince)}`}</span>
            </button>
  )
  return (
    <>
      <p className="bal-intro muted">How much attention each part of your life got in the last 30 days.</p>
      <div className="bal-how">
        <button className="btn ghost sm" aria-expanded={how} onClick={() => setHow(!how)}>How the score works</button>
        {how && <p>Half of the score comes from tasks finished on time, a quarter from habits you kept, and a quarter from progress on goals. It looks at the last 30 days and only counts what you have set up for that area.</p>}
      </div>
      <ul className="bal-list">
        {active.map((r) => <li key={r.id}>{row(r)}</li>)}
        {idle.length > 0 && (
          <li>
            <button className="bal-idle" aria-expanded={showIdle} onClick={() => setShowIdle(!showIdle)}>
              <span>{idle.length} area{idle.length === 1 ? '' : 's'} with nothing yet</span><LineIcon name="chevDown" size={18} />
            </button>
            {showIdle && <ul className="bal-list bal-idle-list">{idle.map((r) => <li key={r.id}>{row(r)}</li>)}</ul>}
          </li>
        )}
      </ul>
    </>
  )
}
