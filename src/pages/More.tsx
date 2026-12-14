import { useMemo, useRef, useState } from 'react'
import { addDays, daysInMonth, fmt, nice, parse, relative, today } from '../lib/dates'
import { allItems, uid, visibleNotifications } from '../lib/engine'
import { emptyState, validateImport } from '../lib/store'
import { Field, LineIcon, OffsetsInput, Pill, stagger, useApp } from '../ui'

function Notifications() {
  const { state, update, go } = useApp()
  const now = new Date().toISOString()
  const list = visibleNotifications(state.notifications, now).sort((a, b) => Number(a.read) - Number(b.read) || b.createdAt.localeCompare(a.createdAt))
  const snooze = (id: string, hours: number) => update((d) => {
    const n = d.notifications.find((x) => x.id === id)!
    n.snoozedUntil = new Date(Date.now() + hours * 3600e3).toISOString()
    n.read = false
  })
  return (
    <section>
      <div className="toolbar">
        <h2 className="section-title">Notifications</h2><span className="spacer" />
        {list.some((n) => !n.read) && <button className="btn ghost sm" onClick={() => update((d) => d.notifications.forEach((n) => { n.read = true }))}>Mark all read</button>}
        {'Notification' in window && Notification.permission === 'default' && <button className="btn ghost sm" onClick={() => Notification.requestPermission()}>Allow browser alerts</button>}
      </div>
      {list.length === 0 ? <p className="muted">No notifications. Reminders appear here as items come due.</p> : (
        <ul className="list">
          {list.slice(0, 60).map((n, k) => (
            <li key={n.id} className={`row ${n.read ? 'read' : 'unread'} enter`} style={stagger(k)}>
              <span className="row-icon" aria-hidden><LineIcon name={n.read ? 'check' : 'bell'} size={20} /></span>
              <button className="row-main linklike" onClick={() => {
                update((d) => { d.notifications.find((x) => x.id === n.id)!.read = true })
                const kind = n.ref.kind
                const focus = kind === 'maintenance' ? state.schedules.find((s) => s.id === n.ref.id)?.assetId : n.ref.id
                go(kind === 'task' ? 'tasks' : kind === 'subscription' || kind === 'income' || kind === 'budget' ? 'money' : 'assets', focus)
              }}>
                <span className="row-title">{n.title}</span>
                <span className="row-sub">{n.body} · {relative(n.createdAt.slice(0, 10))}</span>
              </button>
              <span className="row-actions">
                <button className="btn ghost sm" onClick={() => snooze(n.id, 1)}>1 hour</button>
                <button className="btn ghost sm" onClick={() => snooze(n.id, 24)}>Tomorrow</button>
                {!n.read && <button className="btn ghost sm" onClick={() => update((d) => { d.notifications.find((x) => x.id === n.id)!.read = true })}>Read</button>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Calendar() {
  const { state } = useApp()
  const ref = today()
  const [ym, setYm] = useState(ref.slice(0, 7))
  const [y, m] = parse(ym + '-01')
  const items = useMemo(() => allItems(state, ref), [state, ref])
  // also project recurring tasks forward within the month for planning
  const byDay = new Map<string, typeof items>()
  for (const i of items) if (i.date && i.date.startsWith(ym)) byDay.set(i.date, [...(byDay.get(i.date) ?? []), i])
  const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay()
  const cells: (string | null)[] = [...Array((first + 6) % 7).fill(null), ...Array.from({ length: daysInMonth(y, m) }, (_, i) => fmt(y, m, i + 1))]
  const [sel, setSel] = useState<string>(ref)
  const shift = (n: number) => { const t = new Date(Date.UTC(y, m - 1 + n, 1)); setYm(`${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}`) }
  const selItems = byDay.get(sel) ?? []
  return (
    <section>
      <div className="toolbar">
        <h2 className="section-title">Calendar</h2><span className="spacer" />
        <button className="btn ghost sm" onClick={() => shift(-1)} aria-label="Previous month">‹</button>
        <strong>{nice(ym + '-01', true).replace(/^1 /, '')}</strong>
        <button className="btn ghost sm" onClick={() => shift(1)} aria-label="Next month">›</button>
      </div>
      <div className="cal">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <div key={d} className="cal-h">{d}</div>)}
        {cells.map((c, i) => c ? (
          <button key={c} className={`cal-d ${c === ref ? 'is-today' : ''} ${c === sel ? 'is-sel' : ''}`} onClick={() => setSel(c)}>
            <span>{Number(c.slice(8))}</span>
            <span className="cal-dots">{(byDay.get(c) ?? []).slice(0, 4).map((it) => <i key={it.key} className={`d-${it.status}`} />)}</span>
          </button>
        ) : <div key={'x' + i} />)}
      </div>
      <h3 className="sub-title">{nice(sel, true)}</h3>
      {selItems.length ? <ul className="list">{selItems.map((i) => <li key={i.key} className={`row row-${i.status}`}><span className="row-main"><span className="row-title">{i.title}</span><span className="row-sub">{i.detail}</span></span><Pill status={i.status} /></li>)}</ul> : <p className="muted">Nothing on this day.</p>}
    </section>
  )
}

function Settings() {
  const { state, update, replace, toast } = useApp()
  const file = useRef<HTMLInputElement>(null)
  const [newCat, setNewCat] = useState('')
  const exportJson = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `remember-backup-${today()}.json`
    a.click()
    URL.revokeObjectURL(a.href)
    update((d) => { d.settings.lastBackup = today() })
  }
  return (
    <section>
      <h2 className="section-title">Settings</h2>
      <div className="card">
        <div className="grid2">
          <Field label="Currency">
            <select value={state.settings.currency} onChange={(e) => update((d) => { d.settings.currency = e.target.value })}>
              {['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'AUD', 'CAD', 'LKR', 'MYR'].map((c) => <option key={c}>{c}</option>)}
            </select>
          </Field>
          <Field label="Default task reminders (days before)"><OffsetsInput value={state.settings.taskReminders} onChange={(v) => update((d) => { d.settings.taskReminders = v })} /></Field>
          <Field label="Default subscription reminders (days before)"><OffsetsInput value={state.settings.subReminders} onChange={(v) => update((d) => { d.settings.subReminders = v })} /></Field>
        </div>
      </div>

      <h3 className="sub-title">Categories</h3>
      <div className="card">
        <div className="chips">
          {state.categories.map((c) => (
            <span key={c.id} className="chip">
              <input type="color" value={c.color} aria-label={`${c.name} colour`} onChange={(e) => update((d) => { d.categories.find((x) => x.id === c.id)!.color = e.target.value })} />
              {c.name}
              <button className="icon-btn" aria-label={`Remove ${c.name}`} onClick={() => update((d) => { d.categories = d.categories.filter((x) => x.id !== c.id) })}><LineIcon name="close" size={16} /></button>
            </span>
          ))}
        </div>
        <div className="toolbar">
          <input value={newCat} onChange={(e) => setNewCat(e.target.value)} placeholder="New category" />
          <button className="btn ghost" disabled={!newCat.trim()} onClick={() => { update((d) => { d.categories.push({ id: uid(), name: newCat.trim(), color: '#4c78a8' }) }); setNewCat('') }}>Add</button>
        </div>
      </div>

      <h3 className="sub-title">Backup</h3>
      <div className="card">
        <p>Your data is stored only in this browser on this device. Download a backup regularly{state.settings.lastBackup ? ` (last: ${nice(state.settings.lastBackup, true)})` : ''}.</p>
        <div className="toolbar">
          <button className="btn primary" onClick={exportJson}>Download backup</button>
          <button className="btn ghost" onClick={() => file.current?.click()}>Restore from file</button>
          <input ref={file} type="file" accept="application/json" hidden onChange={async (e) => {
            const f = e.target.files?.[0]
            if (!f) return
            try {
              const s = validateImport(JSON.parse(await f.text()))
              if (confirm('Replace all current data with this backup?')) { replace(s); toast('Backup restored') }
            } catch (err) { alert((err as Error).message) }
            e.target.value = ''
          }} />
          <span className="spacer" />
          <button className="btn danger ghost" onClick={() => { if (confirm('Erase ALL data on this device? This cannot be undone.')) { replace(emptyState()); toast('All data erased') } }}>Erase all data</button>
        </div>
      </div>
      <p className="hint">Remember MVP · data stays on your device · {addDays(today(), 0)}</p>
    </section>
  )
}

export default function More() {
  const [view, setView] = useState<'notifications' | 'calendar' | 'settings'>('notifications')
  return (
    <div className="page">
      <div className="toolbar">
        <div className="tabs" role="tablist">
          {(['notifications', 'calendar', 'settings'] as const).map((v) => (
            <button key={v} role="tab" aria-selected={view === v} className={view === v ? 'tab on' : 'tab'} onClick={() => setView(v)}>{v[0].toUpperCase() + v.slice(1)}</button>
          ))}
        </div>
      </div>
      <div key={view} className="fade-in">{view === 'notifications' ? <Notifications /> : view === 'calendar' ? <Calendar /> : <Settings />}</div>
    </div>
  )
}

export { Notifications }
