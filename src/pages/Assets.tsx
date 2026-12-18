import { useEffect, useState } from 'react'
import { nice, relative, today, unitLabel, type Unit } from '../lib/dates'
import { checkReading, dailyUsage, latestReading, maintInfo, uid } from '../lib/engine'
import { TEMPLATES } from '../lib/store'
import type { Asset, AssetType, MeterUnit, Schedule } from '../lib/types'
import { CategorySelect, Empty, Field, IconText, LineIcon, type LineName, Modal, Pill, money, num, stagger, useApp, usePageAdd, ask } from '../ui'
import { SubNav } from '../subnav'
import { MoreMenu } from '../popover'
import { TaskForm } from './Tasks'
import { AmountInput, DateInput, NumberInput, Select } from '../inputs'
import Renewals, { AssetRenewals } from './Renewals'

const TYPE_ICON: Record<AssetType, LineName> = { vehicle: 'bike', appliance: 'plug', electronics: 'laptop', property: 'home', machine: 'assets', other: 'box' }

export function AssetForm({ asset, onClose, onSaved }: { asset?: Asset; onClose: () => void; onSaved?: (id: string) => void }) {
  const { state, update, toast } = useApp()
  const [a, setA] = useState<Asset>(asset ?? { id: uid(), name: '', type: 'vehicle', categoryId: 'vehicle', readings: [], createdAt: today(), meterUnit: 'km' })
  const [tpl, setTpl] = useState<string>('')
  const [start, setStart] = useState('')
  const [lastService, setLastService] = useState(today())
  const set = (p: Partial<Asset>) => setA((x) => ({ ...x, ...p }))
  // optional fields sit under "More details"; it starts open when editing an asset that has any of them filled in
  const [more, setMore] = useState(() => !!asset && !!(asset.meterUnit || asset.make || asset.model || asset.identifier || asset.purchaseDate
    || asset.purchasePrice !== undefined || asset.currentValue !== undefined || asset.warrantyUntil || asset.noDepreciation || asset.notes))

  const save = () => {
    if (!a.name.trim()) return
    const startReading = num(start)
    update((d) => {
      const out = { ...a, name: a.name.trim() }
      if (!asset && out.meterUnit && startReading !== undefined) out.readings = [{ id: uid(), date: today(), value: startReading }]
      const i = d.assets.findIndex((x) => x.id === a.id)
      if (i >= 0) d.assets[i] = out
      else d.assets.unshift(out)
      const wid = `warranty-${a.id}`
      const wi = d.renewals.findIndex((x) => x.id === wid)
      if (out.warrantyUntil) {
        if (wi >= 0) d.renewals[wi].expires = out.warrantyUntil
        else d.renewals.push({ id: wid, title: `${out.name} warranty`, kind: 'warranty', assetId: a.id, expires: out.warrantyUntil, reminders: [30, 7, 1], history: [], createdAt: today() })
      }
      const t = TEMPLATES.find((x) => x.id === tpl)
      if (!asset && t) {
        for (const it of t.items) {
          d.schedules.push({
            id: uid(), assetId: a.id, title: it.title, timeEvery: it.timeEvery, timeUnit: it.timeUnit,
            meterEvery: out.meterUnit ? it.meterEvery : undefined, baselineDate: lastService,
            baselineReading: out.meterUnit ? startReading : undefined, reminderDays: 7,
            reminderUnits: it.meterEvery ? Math.round(it.meterEvery * 0.1) : undefined, records: [],
          })
        }
      }
    })
    toast(asset ? 'Asset saved' : 'Asset added')
    onSaved?.(a.id)
    onClose()
  }

  return (
    <Modal title={asset ? 'Edit asset' : 'New asset'} onClose={onClose}
      footer={<><span className="spacer" /><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!a.name.trim()} onClick={save}>Save</button></>}>
      {!asset && (
        <Field label="Template (optional)" hint="Adds maintenance schedules">
          <Select value={tpl} onChange={(e) => {
            const t = TEMPLATES.find((x) => x.id === e.target.value)
            setTpl(e.target.value)
            if (t) setMore(true)
            if (t) set({ type: t.assetType, meterUnit: t.meterUnit, categoryId: t.assetType === 'vehicle' ? 'vehicle' : 'home', name: a.name || t.label })
          }}>
            <option value="">No template</option>
            {TEMPLATES.map((t) => <option key={t.id} value={t.id}>{t.label}: {t.items.map((i) => i.title).join(', ')}</option>)}
          </Select>
        </Field>
      )}
      <Field label="Name"><input value={a.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. My Splendor bike" /></Field>
      <div className="grid2">
        <Field label="Type">
          <Select value={a.type} onChange={(e) => set({ type: e.target.value as AssetType })}>
            {Object.keys(TYPE_ICON).map((k) => <option key={k} value={k}>{k[0].toUpperCase() + k.slice(1)}</option>)}
          </Select>
        </Field>
        <Field label="Category"><CategorySelect value={a.categoryId} onChange={(v) => set({ categoryId: v })} /></Field>
      </div>
      <details className="form-more" open={more} onToggle={(e) => setMore(e.currentTarget.open)}>
      <summary>More details</summary>
      <div className="form-more-body">
      <div className="grid2">
        <Field label="Meter (for usage-based service)">
          <Select value={a.meterUnit ?? ''} onChange={(e) => set({ meterUnit: (e.target.value || undefined) as MeterUnit | undefined })}>
            <option value="">No meter</option><option value="km">Kilometres</option><option value="mi">Miles</option><option value="hours">Engine hours</option><option value="litres">Litres</option><option value="cycles">Cycles</option>
          </Select>
        </Field>
        {!asset && a.meterUnit && <Field label="Current reading"><AmountInput unit={a.meterUnit} value={num(start)} onChange={(v) => setStart(v === undefined ? '' : String(v))} /></Field>}
        {!asset && tpl && <Field label="Last serviced on" hint="Schedules count from this date"><DateInput past value={lastService} max={today()} onChange={(v) => v && setLastService(v)} /></Field>}
        <Field label="Make"><input value={a.make ?? ''} onChange={(e) => set({ make: e.target.value || undefined })} /></Field>
        <Field label="Model"><input value={a.model ?? ''} onChange={(e) => set({ model: e.target.value || undefined })} /></Field>
        <Field label="Registration / serial no."><input value={a.identifier ?? ''} onChange={(e) => set({ identifier: e.target.value || undefined })} /></Field>
        <Field label="Purchase date"><DateInput past optional value={a.purchaseDate} onChange={(v) => set({ purchaseDate: v })} /></Field>
        <Field label="Purchase price"><AmountInput currency={state.settings.currency} value={a.purchasePrice} onChange={(v) => set({ purchasePrice: v })} /></Field>
        <Field label="Current value" hint="Leave empty to estimate from the price you paid"><AmountInput currency={state.settings.currency} value={a.currentValue} onChange={(v) => set({ currentValue: v, valueAsOf: v === undefined ? undefined : today() })} /></Field>
        <Field label="Warranty ends"><DateInput optional value={a.warrantyUntil} onChange={(v) => set({ warrantyUntil: v })} /></Field>
      </div>
      <label className="check"><input type="checkbox" checked={!!a.noDepreciation} onChange={(e) => set({ noDepreciation: e.target.checked || undefined })} /> Don't reduce value over time</label>
      <Field label="Notes"><textarea rows={2} value={a.notes ?? ''} onChange={(e) => set({ notes: e.target.value || undefined })} /></Field>
      </div>
      </details>
    </Modal>
  )
}

export function ReadingModal({ asset, onClose }: { asset: Asset; onClose: () => void }) {
  const { update, toast } = useApp()
  const [date, setDate] = useState(today())
  const [val, setVal] = useState('')
  const [warn, setWarn] = useState<string | null>(null)
  const save = (force = false) => {
    const v = num(val)
    if (v === undefined) return
    const chk = checkReading(asset, date, v)
    if (!chk.ok && !force) { setWarn(chk.message); return }
    const reset = !chk.ok && chk.reason === 'lower'
    update((d) => { d.assets.find((x) => x.id === asset.id)!.readings.push({ id: uid(), date, value: v, reset }) })
    toast('Reading saved')
    onClose()
  }
  return (
    <Modal title={`Log reading: ${asset.name}`} onClose={onClose}
      footer={<><span className="spacer" /><button className="btn ghost" onClick={onClose}>Cancel</button>
        {warn ? <button className="btn primary" onClick={() => save(true)}>Yes, save it</button> : <button className="btn primary" onClick={() => save()}>Save</button>}</>}>
      <div className="grid2">
        <Field label="Reading" hint={latestReading(asset) ? `Last: ${latestReading(asset)!.value} on ${nice(latestReading(asset)!.date)}` : undefined}>
          <AmountInput unit={asset.meterUnit} value={num(val)} onChange={(v) => { setVal(v === undefined ? '' : String(v)); setWarn(null) }} />
        </Field>
        <Field label="Date"><DateInput past value={date} max={today()} onChange={(v) => { if (v) { setDate(v); setWarn(null) } }} /></Field>
      </div>
      {warn && <p className="warn">{warn}</p>}
    </Modal>
  )
}

export function ScheduleForm({ assetId, schedule, onClose }: { assetId: string; schedule?: Schedule; onClose: () => void }) {
  const { state, update, toast } = useApp()
  const asset = state.assets.find((a) => a.id === assetId)
  const [s, setS] = useState<Schedule>(schedule ?? {
    id: uid(), assetId, title: '', baselineDate: today(), baselineReading: latestReading(asset)?.value, reminderDays: 7, records: [],
    timeEvery: 6, timeUnit: 'month', meterEvery: asset?.meterUnit ? 3000 : undefined,
  })
  const set = (p: Partial<Schedule>) => setS((x) => ({ ...x, ...p }))
  const ok = s.title.trim() && (s.timeEvery || s.meterEvery)
  return (
    <Modal title={schedule ? 'Edit maintenance schedule' : 'New maintenance schedule'} onClose={onClose}
      footer={<>
        {schedule && <button className="btn danger ghost" onClick={async () => { if (await ask({ title: 'Delete this schedule?', body: 'Its service history is deleted too.', ok: 'Delete', danger: true })) { update((d) => { d.schedules = d.schedules.filter((x) => x.id !== s.id) }); onClose() } }}>Delete</button>}
        <span className="spacer" /><button className="btn ghost" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={!ok} onClick={() => {
          update((d) => { const i = d.schedules.findIndex((x) => x.id === s.id); if (i >= 0) d.schedules[i] = s; else d.schedules.push(s) })
          toast('Schedule saved'); onClose()
        }}>Save</button></>}>
      <Field label="Service name"><input value={s.title} onChange={(e) => set({ title: e.target.value })} placeholder="e.g. Engine oil change" /></Field>
      <p className="hint">Set one or both. The service is due at whichever comes first.</p>
      <div className="repeat-box">
        <span>Every</span>
        <NumberInput optional label="Every how many" min={1} max={999} value={s.timeEvery} onChange={(v) => set({ timeEvery: v || undefined })} placeholder="—" />
        <Select value={s.timeUnit ?? 'month'} onChange={(e) => set({ timeUnit: e.target.value as Unit })}>
          <option value="day">days</option><option value="week">weeks</option><option value="month">months</option><option value="year">years</option>
        </Select>
      </div>
      {asset?.meterUnit && (
        <div className="repeat-box">
          <span>or every</span>
          <NumberInput optional className="wide" label={`Every how many ${asset.meterUnit}`} min={1} max={9999999} step={500} value={s.meterEvery} onChange={(v) => set({ meterEvery: v || undefined })} placeholder="—" />
          <span>{asset.meterUnit}</span>
        </div>
      )}
      <div className="grid2">
        <Field label="Last done on"><DateInput past value={s.baselineDate} onChange={(v) => v && set({ baselineDate: v })} /></Field>
        {asset?.meterUnit && <Field label="Reading then"><AmountInput unit={asset.meterUnit} value={s.baselineReading} onChange={(v) => set({ baselineReading: v })} /></Field>}
        <Field label="Remind before"><NumberInput min={0} max={365} unit="days" value={s.reminderDays} onChange={(v) => set({ reminderDays: v ?? 0 })} /></Field>
        {asset?.meterUnit && <Field label="Remind when this much is left"><AmountInput unit={asset.meterUnit} value={s.reminderUnits} onChange={(v) => set({ reminderUnits: v })} /></Field>}
      </div>
    </Modal>
  )
}

export function RecordServiceModal({ scheduleId, onClose }: { scheduleId: string; onClose: () => void }) {
  const { state, update, toast } = useApp()
  const s = state.schedules.find((x) => x.id === scheduleId)!
  const asset = state.assets.find((a) => a.id === s.assetId)
  const [date, setDate] = useState(today())
  const [reading, setReading] = useState(String(latestReading(asset)?.value ?? ''))
  const [cost, setCost] = useState('')
  const [provider, setProvider] = useState(s.records[0]?.provider ?? '')
  const [notes, setNotes] = useState('')
  const save = () => {
    const r = num(reading)
    update((d) => {
      d.schedules.find((x) => x.id === s.id)!.records.unshift({ id: uid(), date, reading: r, cost: num(cost), provider: provider || undefined, notes: notes || undefined })
      d.schedules.find((x) => x.id === s.id)!.snoozedUntil = undefined
      const a = d.assets.find((x) => x.id === s.assetId)
      if (a?.meterUnit && r !== undefined && (latestReading(a)?.value ?? -1) < r) a.readings.push({ id: uid(), date, value: r })
    })
    toast('Service recorded. Next due recalculated.')
    onClose()
  }
  return (
    <Modal title={`Record service: ${s.title}`} onClose={onClose}
      footer={<><span className="spacer" /><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" onClick={save}>Save</button></>}>
      <div className="grid2">
        <Field label="Date"><DateInput past value={date} max={today()} onChange={(v) => v && setDate(v)} /></Field>
        {asset?.meterUnit && <Field label="Reading"><AmountInput unit={asset.meterUnit} value={num(reading)} onChange={(v) => setReading(v === undefined ? '' : String(v))} /></Field>}
        <Field label="Cost"><AmountInput currency={state.settings.currency} value={num(cost)} onChange={(v) => setCost(v === undefined ? '' : String(v))} /></Field>
        <Field label="Service provider"><input value={provider} onChange={(e) => setProvider(e.target.value)} placeholder="Garage or technician" /></Field>
      </div>
      <Field label="Notes"><input value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
    </Modal>
  )
}

function AssetDetail({ asset, onBack }: { asset: Asset; onBack: () => void }) {
  const { state, update, toast } = useApp()
  const [modal, setModal] = useState<null | 'edit' | 'reading' | 'schedule' | 'task' | { schedule: Schedule } | { record: string }>(null)
  const ref = today()
  const cur = state.settings.currency
  const schedules = state.schedules.filter((s) => s.assetId === asset.id)
  const tasks = state.tasks.filter((t) => t.assetId === asset.id && t.status === 'active')
  const records = schedules.flatMap((s) => s.records.map((r) => ({ ...r, title: s.title }))).sort((a, b) => (a.date < b.date ? 1 : -1))
  const serviceCost = records.reduce((s, r) => s + (r.cost ?? 0), 0)
  const taskCost = state.tasks.filter((t) => t.assetId === asset.id).flatMap((t) => t.history).reduce((s, c) => s + (c.cost ?? 0), 0)
  const rate = dailyUsage(asset, ref)
  const lr = latestReading(asset)
  usePageAdd('New schedule', () => setModal('schedule'))

  return (
    <div className="page">
      <button className="btn ghost back" onClick={onBack}><IconText name="back">All assets</IconText></button>
      <div className="card detail-head enter">
        <div>
          <h2 className="icon-text"><LineIcon name={TYPE_ICON[asset.type]} size={24} />{asset.name}</h2>
          <p className="muted">{[asset.make, asset.model, asset.identifier].filter(Boolean).join(' · ') || asset.type}</p>
          <dl className="facts">
            {asset.meterUnit && <><dt>Meter</dt><dd>{lr ? `${lr.value.toLocaleString('en-IN')} ${asset.meterUnit} (${relative(lr.date, ref)})` : 'No reading yet'}</dd></>}
            {rate && <><dt>Average use</dt><dd>{rate.toFixed(1)} {asset.meterUnit}/day</dd></>}
            {asset.purchaseDate && <><dt>Bought</dt><dd>{nice(asset.purchaseDate, true)}{asset.purchasePrice ? ` · ${money(asset.purchasePrice, cur)}` : ''}</dd></>}
            {asset.warrantyUntil && <><dt>Warranty</dt><dd>{asset.warrantyUntil < ref ? 'Ended' : 'Until'} {nice(asset.warrantyUntil, true)}</dd></>}
            <dt>Spent on upkeep</dt><dd>{money(serviceCost + taskCost, cur)}</dd>
          </dl>
        </div>
        <div className="head-actions">
          {asset.meterUnit && <button className="btn primary" onClick={() => setModal('reading')}>Log reading</button>}
          <button className="btn ghost" onClick={() => setModal('task')}><LineIcon name="plus" size={16} /> Task</button>
          <MoreMenu label={`More for ${asset.name}`} items={[
            { label: 'Edit', icon: 'review', onClick: () => setModal('edit') },
            { label: 'Delete', icon: 'close', danger: true, onClick: async () => {
              if (!(await ask({ title: `Delete ${asset.name}?`, body: 'Its schedules and service history are deleted too. Linked tasks are kept.', ok: 'Delete', danger: true }))) return
              update((d) => { d.assets = d.assets.filter((a) => a.id !== asset.id); d.schedules = d.schedules.filter((s) => s.assetId !== asset.id); d.tasks.forEach((t) => { if (t.assetId === asset.id) t.assetId = undefined }) })
              toast('Asset deleted'); onBack()
            } },
          ]} />
        </div>
      </div>

      <h2 className="section-title">Maintenance</h2>
      {schedules.length === 0 ? <Empty place="asset-schedules" action={{ onClick: () => setModal('schedule') }} /> : (
        <ul className="list">
          {schedules.map((s, k) => {
            const m = maintInfo(s, asset, ref)
            const rule = [s.meterEvery && asset.meterUnit ? `${s.meterEvery.toLocaleString('en-IN')} ${asset.meterUnit}` : null, s.timeEvery && s.timeUnit ? unitLabel(s.timeEvery, s.timeUnit) : null].filter(Boolean).join(' or ')
            return (
              <li key={s.id} className={`row row-${m.status} enter`} style={stagger(k)}>
                <span className="row-icon" aria-hidden><LineIcon name="wrench" size={20} /></span>
                <button className="row-main linklike" onClick={() => setModal({ schedule: s })}>
                  <span className="row-title">{s.title}</span>
                  <span className="row-sub">Every {rule} · last {nice(m.lastDate)}{m.lastReading !== undefined && asset.meterUnit ? ` at ${m.lastReading.toLocaleString('en-IN')}` : ''}</span>
                  <span className="row-sub strong">
                    Next: {[m.dueReading !== null ? `${m.dueReading.toLocaleString('en-IN')} ${asset.meterUnit}` : null, m.dueDate ? nice(m.dueDate, true) : null].filter(Boolean).join(' or ')}
                    {m.remainingUnits !== null ? ` · ${m.remainingUnits >= 0 ? `${Math.round(m.remainingUnits).toLocaleString('en-IN')} ${asset.meterUnit} left` : `${Math.abs(Math.round(m.remainingUnits))} ${asset.meterUnit} over`}` : ''}
                    {m.estDate ? ` · est. ${nice(m.estDate)}` : m.dueReading !== null && !rate ? ' · log readings to estimate a date' : ''}
                  </span>
                </button>
                <Pill status={m.status} />
                <span className="row-actions"><button className="btn primary sm" onClick={() => setModal({ record: s.id })}>Record service</button></span>
              </li>
            )
          })}
        </ul>
      )}

      {tasks.length > 0 && <>
        <h2 className="section-title">Tasks</h2>
        <ul className="list">{tasks.map((t) => <li key={t.id} className="row"><span className="row-icon"><LineIcon name="check" size={20} /></span><span className="row-main"><span className="row-title">{t.title}</span><span className="row-sub">Due {nice(t.dueDate)}</span></span></li>)}</ul>
      </>}

      <AssetRenewals assetId={asset.id} />

      <h2 className="section-title">Service history</h2>
      {records.length === 0 ? <p className="muted">No services recorded yet.</p> : (
        <ul className="list hist-list">{records.map((r) => (
          <li key={r.id} className="row hist-row">
            <span className="row-icon" aria-hidden><LineIcon name="wrench" size={18} /></span>
            <span className="row-main">
              <span className="row-title">{r.title}</span>
              <span className="row-sub">{[nice(r.date, true), r.reading != null ? `${r.reading.toLocaleString('en-IN')}${asset.meterUnit ? ' ' + asset.meterUnit : ''}` : '', r.provider ?? '', r.notes ?? ''].filter(Boolean).join(' · ')}</span>
            </span>
            {r.cost != null && <span className="hist-amt">{money(r.cost, cur)}</span>}
          </li>
        ))}</ul>
      )}

      {asset.meterUnit && asset.readings.length > 0 && <>
        <h2 className="section-title">Readings</h2>
        <ul className="list hist-list">{[...asset.readings].sort((a, b) => (a.date < b.date ? 1 : -1)).map((r) => (
          <li key={r.id} className="row hist-row">
            <span className="row-icon" aria-hidden><LineIcon name="trend" size={18} /></span>
            <span className="row-main">
              <span className="row-title">{r.value.toLocaleString('en-IN')} {asset.meterUnit}{r.reset ? ' (meter reset)' : ''}</span>
              <span className="row-sub">{nice(r.date, true)}</span>
            </span>
            <MoreMenu className="row-more" label={`More actions for reading of ${nice(r.date, true)}`} items={[
              { label: 'Remove', icon: 'close', onClick: () => update((d) => { const a = d.assets.find((x) => x.id === asset.id)!; a.readings = a.readings.filter((x) => x.id !== r.id) }) },
            ]} />
          </li>
        ))}</ul>
      </>}

      {modal === 'edit' && <AssetForm asset={asset} onClose={() => setModal(null)} />}
      {modal === 'reading' && <ReadingModal asset={asset} onClose={() => setModal(null)} />}
      {modal === 'schedule' && <ScheduleForm assetId={asset.id} onClose={() => setModal(null)} />}
      {modal === 'task' && <TaskForm presetAssetId={asset.id} onClose={() => setModal(null)} />}
      {modal && typeof modal === 'object' && 'schedule' in modal && <ScheduleForm assetId={asset.id} schedule={modal.schedule} onClose={() => setModal(null)} />}
      {modal && typeof modal === 'object' && 'record' in modal && <RecordServiceModal scheduleId={modal.record} onClose={() => setModal(null)} />}
    </div>
  )
}

export default function Assets() {
  const { state, focus } = useApp()
  const [sel, setSel] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [reading, setReading] = useState<Asset | null>(null)
  const [tab, setTab] = useState<'assets' | 'renewals'>(focus && state.renewals.some((r) => r.id === focus) ? 'renewals' : 'assets')
  const ref = today()

  useEffect(() => {
    if (focus && state.renewals.some((r) => r.id === focus)) { setSel(null); setTab('renewals') }
    else if (focus && state.assets.some((a) => a.id === focus)) setSel(focus)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus])

  const selected = state.assets.find((a) => a.id === sel)
  if (selected) return <AssetDetail asset={selected} onBack={() => setSel(null)} />

  const tabs = (
    <div className="toolbar">
      <SubNav label="Assets sections" value={tab} onChange={setTab} items={[['assets', 'Assets'], ['renewals', 'Renewals']] as const} />
    </div>
  )
  if (tab === 'renewals') return <div className="page narrow">{tabs}<div className="fade-in"><Renewals hlId={focus} /></div></div>

  return (
    <div className="page narrow">
      {tabs}
      {state.assets.length === 0 ? (
        <Empty place="assets" action={{ onClick: () => setAdding(true) }} />
      ) : (
        <div className="asset-grid">
          {state.assets.map((a, k) => {
            const infos = state.schedules.filter((s) => s.assetId === a.id).map((s) => ({ s, m: maintInfo(s, a, ref) }))
            const order = ['overdue', 'due', 'soon', 'ok', 'none']
            const worst = infos.sort((x, y) => order.indexOf(x.m.status) - order.indexOf(y.m.status) || (x.m.effectiveDate ?? '9').localeCompare(y.m.effectiveDate ?? '9'))[0]
            const lr = latestReading(a)
            return (
              <div key={a.id} className={`card asset-card lift enter row-${worst?.m.status ?? 'none'}`} style={stagger(k)}>
                <button className="linklike asset-open" onClick={() => setSel(a.id)}>
                  <span className="asset-name icon-text"><LineIcon name={TYPE_ICON[a.type]} size={20} />{a.name}</span>
                  {lr && <span className="muted">{lr.value.toLocaleString('en-IN')} {a.meterUnit}</span>}
                  {worst ? <span className="asset-next">{worst.s.title}: {worst.m.effectiveDate ? relative(worst.m.effectiveDate, ref) : worst.m.remainingUnits !== null ? `${Math.round(worst.m.remainingUnits)} ${a.meterUnit} left` : ''}</span> : <span className="muted">No schedules</span>}
                </button>
                <div className="asset-foot">
                  {worst && <Pill status={worst.m.status} />}
                  <span className="spacer" />
                  {a.meterUnit && <MoreMenu label={`More for ${a.name}`} items={[{ label: 'Log reading', icon: 'timer', onClick: () => setReading(a) }]} />}
                </div>
              </div>
            )
          })}
        </div>
      )}
      {adding && <AssetForm onClose={() => setAdding(false)} onSaved={(id) => setSel(id)} />}
      {reading && <ReadingModal asset={reading} onClose={() => setReading(null)} />}
    </div>
  )
}
