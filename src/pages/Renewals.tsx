// Renewals: insurance, PUC, licence, warranty and other documents that expire and need renewing.
import { useEffect, useRef, useState } from 'react'
import { nice, relative, today, type Unit } from '../lib/dates'
import { renewalStatus, uid } from '../lib/engine'
import { groupRenewals, nextExpiry, renew, RENEWAL_KINDS, RENEWAL_KIND_LIST, suggestTitle } from '../lib/renewals'
import type { Renewal, RenewalKind } from '../lib/types'
import { Empty, Field, LineIcon, Modal, money, stagger, useApp, usePageAdd, ask } from '../ui'
import { AmountInput, DateInput, NumberInput, Select } from '../inputs'
import { OffsetsInput } from '../ui'
import { Attachments } from './TaskExtras'

export function RenewalForm({ renewal, presetAssetId, onClose }: { renewal?: Renewal; presetAssetId?: string; onClose: () => void }) {
  const { state, update, toast } = useApp()
  const [r, setR] = useState<Renewal>(renewal ?? {
    id: uid(), title: '', kind: 'insurance', assetId: presetAssetId, expires: today(), reminders: [30, 7, 1],
    every: 1, unit: 'year', history: [], createdAt: today(),
  })
  const [titled, setTitled] = useState(!!renewal)
  const set = (p: Partial<Renewal>) => setR((x) => ({ ...x, ...p }))
  const assetName = (id?: string) => state.assets.find((a) => a.id === id)?.name
  const pickKind = (kind: RenewalKind) => {
    const k = RENEWAL_KINDS[kind]
    set({ kind, every: k.every, unit: k.unit, ...(!titled || !r.title.trim() ? { title: suggestTitle(kind, assetName(r.assetId)) } : {}) })
    if (!r.title.trim()) setTitled(false)
  }
  const pickAsset = (id: string) => {
    const assetId = id || undefined
    set({ assetId, ...(!titled || !r.title.trim() ? { title: suggestTitle(r.kind, assetName(assetId)) } : {}) })
  }
  const save = () => {
    if (!r.title.trim() || !r.expires) return
    const out: Renewal = { ...r, title: r.title.trim(), provider: r.provider?.trim() || undefined, number: r.number?.trim() || undefined }
    update((d) => {
      const i = d.renewals.findIndex((x) => x.id === out.id)
      if (i >= 0) d.renewals[i] = out
      else d.renewals.unshift(out)
      // keep the asset's own warranty date in step for older app versions
      if (out.id === `warranty-${out.assetId}`) { const a = d.assets.find((x) => x.id === out.assetId); if (a) a.warrantyUntil = out.expires }
    })
    toast(renewal ? 'Renewal saved' : 'Renewal added')
    onClose()
  }
  return (
    <Modal title={renewal ? 'Edit renewal' : 'New renewal'} onClose={onClose}
      footer={<><span className="spacer" /><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!r.title.trim() || !r.expires} onClick={save}>Save</button></>}>
      <div className="grid2">
        <Field label="Kind">
          <Select value={r.kind} onChange={(e) => pickKind(e.target.value as RenewalKind)}>
            {RENEWAL_KIND_LIST.map((k) => <option key={k} value={k}>{RENEWAL_KINDS[k].label}</option>)}
          </Select>
        </Field>
        <Field label="Linked asset">
          <Select value={r.assetId ?? ''} onChange={(e) => pickAsset(e.target.value)}>
            <option value="">None</option>
            {state.assets.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </Select>
        </Field>
      </div>
      <Field label="Title"><input value={r.title} onChange={(e) => { setTitled(true); set({ title: e.target.value }) }} placeholder="e.g. Activa insurance" /></Field>
      <div className="grid2">
        <Field label="Provider"><input value={r.provider ?? ''} onChange={(e) => set({ provider: e.target.value || undefined })} placeholder="Company or office" /></Field>
        <Field label="Policy or document number"><input value={r.number ?? ''} onChange={(e) => set({ number: e.target.value || undefined })} /></Field>
        <Field label="Expires on"><DateInput value={r.expires} onChange={(v) => v && set({ expires: v })} /></Field>
        <Field label="Cost"><AmountInput currency={state.settings.currency} value={r.cost} onChange={(v) => set({ cost: v })} /></Field>
      </div>
      <Field label="Renews every" hint="Used to suggest the next expiry. Leave empty to choose it each time.">
        <div className="repeat-box">
          <NumberInput optional label="Every how many" min={1} max={99} value={r.every} onChange={(v) => set({ every: v || undefined, unit: v ? r.unit ?? 'year' : r.unit })} placeholder="—" />
          <Select value={r.unit ?? 'year'} onChange={(e) => set({ unit: e.target.value as Unit })}>
            <option value="day">days</option><option value="week">weeks</option><option value="month">months</option><option value="year">years</option>
          </Select>
        </div>
      </Field>
      <Field label="Remind me (days before)" hint="0 = on the day. Several allowed, e.g. 30, 7, 1"><OffsetsInput value={r.reminders} onChange={(v) => set({ reminders: v })} /></Field>
      <Field label="Notes"><textarea rows={2} value={r.notes ?? ''} onChange={(e) => set({ notes: e.target.value || undefined })} /></Field>
      <Field label="Attachments"><Attachments target={{ kind: 'renewal', id: r.id }} value={r.attachments ?? []} onChange={(v) => set({ attachments: v.length ? v : undefined })} /></Field>
    </Modal>
  )
}

export function RenewDialog({ renewal, onClose }: { renewal: Renewal; onClose: () => void }) {
  const { state, update, toast } = useApp()
  const [expires, setExpires] = useState(nextExpiry(renewal) ?? '')
  const [date, setDate] = useState(today())
  const [cost, setCost] = useState<number | undefined>(renewal.cost)
  const save = () => {
    if (!expires) return
    const next = renew(renewal, { date, cost, expires })
    update((d) => {
      const i = d.renewals.findIndex((x) => x.id === renewal.id)
      if (i >= 0) d.renewals[i] = next
      if (cost) {
        d.manualExpenses.push({ id: uid(), date, amount: cost, categoryId: renewal.kind === 'insurance' || renewal.kind === 'health' ? 'insurance' : 'bills', note: `Renewed: ${renewal.title}` })
      }
      if (renewal.id.startsWith('warranty-')) { const a = d.assets.find((x) => x.id === renewal.assetId); if (a) a.warrantyUntil = expires }
    })
    toast(`Renewed till ${nice(expires, true)}`)
    onClose()
  }
  return (
    <Modal title={`Renew: ${renewal.title}`} onClose={onClose}
      footer={<><span className="spacer" /><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!expires} onClick={save}>Renew</button></>}>
      <p className="muted">Current expiry: {nice(renewal.expires, true)}</p>
      <div className="grid2">
        <Field label="New expiry"><DateInput value={expires} onChange={(v) => v && setExpires(v)} /></Field>
        <Field label="Renewed on"><DateInput past value={date} max={today()} onChange={(v) => v && setDate(v)} /></Field>
        <Field label="Cost" hint="Added to your expenses"><AmountInput currency={state.settings.currency} value={cost} onChange={setCost} /></Field>
      </div>
    </Modal>
  )
}

function RenewalRow({ r, k, hl, onRenew, onEdit }: { r: Renewal; k: number; hl: boolean; onRenew: () => void; onEdit: () => void }) {
  const { state, update } = useApp()
  const [menu, setMenu] = useState(false)
  const el = useRef<HTMLLIElement>(null)
  useEffect(() => { if (hl) el.current?.scrollIntoView({ block: 'center' }) }, [hl])
  const ref = today()
  const rs = renewalStatus(r, ref)
  const kind = RENEWAL_KINDS[r.kind]
  const cls = r.notRenewing ? 'none' : rs.state === 'expired' ? 'overdue' : rs.state === 'soon' ? 'soon' : 'ok'
  const sub = [kind.label, r.provider, (() => { const rel = relative(r.expires, ref); const d = nice(r.expires, true); return rel === nice(r.expires) ? `expires ${d}` : `expires ${d} (${rel})` })()].filter(Boolean).join(' · ')
  return (
    <li ref={el} className={`row row-${cls} enter${hl ? ' hl' : ''}`} style={stagger(k)}>
      <span className="row-icon" aria-hidden><LineIcon name={kind.icon} size={20} /></span>
      <button className="row-main linklike" onClick={onEdit}>
        <span className="row-title">{r.title}{r.cost ? <span className="muted"> {money(r.cost, state.settings.currency)}</span> : null}</span>
        <span className="row-sub">{sub}</span>
      </button>
      <span className="row-actions ren-actions">
        <button className="btn primary sm" onClick={onRenew}>Renew</button>
        <button className="btn ghost sm" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((v) => !v)}>More</button>
        {menu && (
          <span className="ren-menu" role="menu">
            <button role="menuitem" className="btn ghost sm" onClick={() => { setMenu(false); onEdit() }}>Edit</button>
            <button role="menuitem" className="btn ghost sm" onClick={() => { setMenu(false); update((d) => { const x = d.renewals.find((y) => y.id === r.id)!; x.notRenewing = x.notRenewing ? undefined : true }) }}>{r.notRenewing ? 'Renewing again' : 'Not renewing'}</button>
            <button role="menuitem" className="btn danger ghost sm" onClick={async () => {
              setMenu(false)
              if (await ask({ title: `Delete ${r.title}?`, body: 'Its renewal history is deleted too.', ok: 'Delete', danger: true })) update((d) => { d.renewals = d.renewals.filter((x) => x.id !== r.id) })
            }}>Delete</button>
          </span>
        )}
      </span>
    </li>
  )
}

export function RenewalList({ list, hlId, onRenew, onEdit }: { list: Renewal[]; hlId?: string; onRenew: (r: Renewal) => void; onEdit: (r: Renewal) => void }) {
  const g = groupRenewals(list, today())
  const [showOff, setShowOff] = useState(false)
  const section = (title: string, items: Renewal[]) => items.length > 0 && (
    <section key={title}>
      <h2 className="section-title">{title}</h2>
      <ul className="list">{items.map((r, k) => <RenewalRow key={r.id} r={r} k={k} hl={r.id === hlId} onRenew={() => onRenew(r)} onEdit={() => onEdit(r)} />)}</ul>
    </section>
  )
  return (
    <>
      {section('Expired', g.expired)}
      {section('Next 30 days', g.soon)}
      {section('Later', g.later)}
      {g.notRenewing.length > 0 && <>
        <button className="btn ghost sm" aria-expanded={showOff} onClick={() => setShowOff((v) => !v)}>{showOff ? 'Hide' : 'Show'} not renewing ({g.notRenewing.length})</button>
        {showOff && section('Not renewing', g.notRenewing)}
      </>}
    </>
  )
}

export default function Renewals({ hlId }: { hlId?: string }) {
  const { state } = useApp()
  const [form, setForm] = useState<null | 'new' | Renewal>(null)
  const [renewing, setRenewing] = useState<Renewal | null>(null)
  usePageAdd('New renewal', () => setForm('new'))
  return (
    <>
      {state.renewals.length === 0 ? (
        <Empty title="No renewals yet"><p>Never miss insurance, PUC or a licence renewal. Add one and Remember reminds you 30, 7 and 1 day before.</p><p><button className="btn primary" onClick={() => setForm('new')}>Add a renewal</button></p></Empty>
      ) : <RenewalList list={state.renewals} hlId={hlId} onRenew={setRenewing} onEdit={setForm} />}
      {form && <RenewalForm renewal={form === 'new' ? undefined : form} onClose={() => setForm(null)} />}
      {renewing && <RenewDialog renewal={state.renewals.find((x) => x.id === renewing.id) ?? renewing} onClose={() => setRenewing(null)} />}
    </>
  )
}

/** Renewals of one asset, shown on its detail page. */
export function AssetRenewals({ assetId }: { assetId: string }) {
  const { state } = useApp()
  const list = state.renewals.filter((r) => r.assetId === assetId)
  const [form, setForm] = useState<null | 'new' | Renewal>(null)
  const [renewing, setRenewing] = useState<Renewal | null>(null)
  return (
    <>
      <h2 className="section-title">Renewals</h2>
      {list.length === 0 ? <p className="muted">No insurance, PUC or warranty added yet.</p> : <RenewalList list={list} onRenew={setRenewing} onEdit={setForm} />}
      <p><button className="btn ghost" onClick={() => setForm('new')}>Add renewal</button></p>
      {form && <RenewalForm renewal={form === 'new' ? undefined : form} presetAssetId={assetId} onClose={() => setForm(null)} />}
      {renewing && <RenewDialog renewal={state.renewals.find((x) => x.id === renewing.id) ?? renewing} onClose={() => setRenewing(null)} />}
    </>
  )
}
