// Small goal pieces shared by the task, habit and money pages (kept tiny; the Goals page itself is lazy).
import type { Goal } from './lib/types'
import { Field, useApp } from './ui'
import { Select } from './select'

/** A dot and a name for the goal an item belongs to. */
export function GoalChip({ id }: { id?: string }) {
  const { state } = useApp()
  const g = id ? (state.goals ?? []).find((x) => x.id === id) : undefined
  if (!g) return null
  return <span className="goal-chip"><i style={{ background: g.color }} />{g.name}</span>
}

/** "Goal" select for task and habit forms. Hidden until a goal exists. */
export function GoalField({ value, onChange }: { value?: string; onChange: (v: string | undefined) => void }) {
  const { state } = useApp()
  const goals: Goal[] = (state.goals ?? []).filter((g) => !g.done || g.id === value)
  if (!goals.length) return null
  return (
    <Field label="Goal">
      <Select value={value ?? ''} onChange={(e) => onChange(e.target.value || undefined)}>
        <option value="">None</option>
        {goals.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
      </Select>
    </Field>
  )
}
