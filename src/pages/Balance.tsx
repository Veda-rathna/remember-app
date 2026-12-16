// L2: life balance. One row per life area: how much attention it got in the last 30 days.
import { useMemo } from 'react'
import { areaBalance } from '../lib/balance'
import { today } from '../lib/dates'
import { useApp } from '../ui'
import './balance.css'

const ago = (n: number) => (n === 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`)

export default function Balance() {
  const { state, go } = useApp()
  const ref = today()
  const rows = useMemo(() => areaBalance(state, ref).sort((a, b) => Number(b.neglected) - Number(a.neglected) || (a.score ?? -1) - (b.score ?? -1) || a.name.localeCompare(b.name)), [state, ref])
  return (
    <>
      <p className="bal-intro muted">How much attention each part of your life got in the last 30 days.</p>
      <details className="bal-how">
        <summary>How the score works</summary>
        <p>Half of the score comes from tasks finished on time, a quarter from habits you kept, and a quarter from progress on goals. It looks at the last 30 days and only counts what you have set up for that area.</p>
      </details>
      <ul className="bal-list">
        {rows.map((r) => (
          <li key={r.id}>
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
          </li>
        ))}
      </ul>
    </>
  )
}
