import { DurationInput } from '../inputs'
import '../actualTime.css'
import { Field } from '../ui'

/** "How long did it take?" for the complete modal. Optional. */
export function ActualTime({ value, onChange }: { value?: number; onChange: (v: number | undefined) => void }) {
  return (
    <div className="est-field">
      <Field label="How long did it take? (optional)">
        <DurationInput value={value} onChange={onChange} />
      </Field>
    </div>
  )
}
