// L1: life area parts: a picker, a small chip and the settings card.
import { ColorInput, Select } from './inputs'
import { areaById, deleteArea, visibleAreas } from './lib/areas'
import { uid } from './lib/engine'
import { LineIcon, ask, useApp } from './ui'
import { MoreMenu } from './popover'
import './areas.css'

export function AreaSelect({ value, onChange, label = 'Area' }: { value?: string; onChange: (v: string | undefined) => void; label?: string }) {
  const { state } = useApp()
  const list = visibleAreas(state)
  const cur = areaById(state, value)
  return (
    <Select value={value ?? ''} aria-label={label} onChange={(e) => onChange(e.target.value || undefined)}>
      <option value="">No area</option>
      {cur?.hidden && <option value={cur.id}>{cur.name}</option>}
      {list.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
    </Select>
  )
}

export function AreaDot({ id, sep }: { id?: string; sep?: boolean }) {
  const { state } = useApp()
  const a = areaById(state, id)
  if (!a) return null
  return <><span className="ara-dot"><i style={{ background: a.color }} />{a.name}</span>{sep ? ' · ' : null}</>
}

export function AreaSettings() {
  const { state, update, toast } = useApp()
  return (
    <>
      <h2 className="st-h">Life areas</h2>
      <div className="card st-card">
        {state.lifeAreas.map((a) => (
          <div key={a.id} className={`st-row st-area${a.hidden ? ' ara-off' : ''}`}>
            <ColorInput value={a.color} label={`${a.name} colour`} onChange={(v) => update((d) => { const x = d.lifeAreas.find((y) => y.id === a.id); if (x) x.color = v })} />
            <input value={a.name} aria-label="Area name" onBlur={() => { if (!a.name.trim()) update((d) => { const x = d.lifeAreas.find((y) => y.id === a.id); if (x) x.name = 'New area' }) }} onChange={(e) => update((d) => { const x = d.lifeAreas.find((y) => y.id === a.id); if (x) x.name = e.target.value })} />
            {a.hidden && <span className="pill">Hidden</span>}
            <MoreMenu label={`More for ${a.name || 'this area'}`} items={[
              { label: a.hidden ? 'Show' : 'Hide', icon: a.hidden ? 'play' : 'pause', onClick: () => update((d) => { const x = d.lifeAreas.find((y) => y.id === a.id); if (x) x.hidden = !x.hidden || undefined }) },
              { label: 'Delete', icon: 'close', danger: true, onClick: async () => {
                if (await ask({ title: `Delete ${a.name || 'this area'}?`, body: 'Tasks, habits, goals and plans in it stay, but lose this area.', ok: 'Delete', danger: true })) {
                  update((d) => { deleteArea(d, a.id) }); toast('Area deleted')
                }
              } },
            ]} />
          </div>
        ))}
        <div className="st-block">
          <button className="btn ghost sm" onClick={() => update((d) => { d.lifeAreas.push({ id: uid(), name: 'New area', color: '#4c78a8', createdAt: new Date().toISOString() }) })}><LineIcon name="plus" size={16} /> Add area</button>
        </div>
      </div>
    </>
  )
}
