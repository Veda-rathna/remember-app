import { useRef, useState } from 'react'
import { addDays, nice, relative, today } from '../lib/dates'
import { uid, visibleNotifications } from '../lib/engine'
import { emptyState, validateImport } from '../lib/store'
import { Field, LineIcon, OffsetsInput, stagger, useApp } from '../ui'
import { AppSettings, GoogleSettings, NotifySettings } from './SettingsMore'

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
      <h2 className="sr-only">Notifications</h2>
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
                <span className="row-sub">{n.body}{n.createdAt.slice(0, 10) !== today() ? ` · ${relative(n.createdAt.slice(0, 10))}` : ''}</span>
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

function Settings() {
  const { state, update, replace, toast, user, sync, signOut } = useApp()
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
      <h2 className="section-title">Account</h2>
      <div className="card account-card">
        <div className="account-who">
          <b>{user?.name || user?.email}</b>
          {user?.name && <span className="muted">{user.email}</span>}
          <span className={`sync-line sync-${sync}`}>{{ saved: 'All changes saved to your account', saving: 'Saving changes…', loading: 'Loading…', offline: 'Offline: changes are kept on this device and saved when you are back online', error: 'Could not save. Retrying shortly.' }[sync ?? 'saved']}</span>
        </div>
        <button className="btn ghost" onClick={signOut}>Sign out</button>
      </div>

      <NotifySettings />
      <GoogleSettings />
      <AppSettings />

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
        <p>Your data is saved in your account and available on any device you sign in to. You can also download a copy{state.settings.lastBackup ? ` (last: ${nice(state.settings.lastBackup, true)})` : ''}.</p>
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
          <button className="btn danger ghost" onClick={() => { if (confirm('Erase ALL data in your account, on every device? This cannot be undone.')) { replace(emptyState()); toast('All data erased') } }}>Erase all data</button>
        </div>
      </div>
      <p className="hint">Remember · signed in as {user?.email} · {addDays(today(), 0)}</p>
    </section>
  )
}

export default function More() {
  const { focus, state, update } = useApp()
  const [view, setView] = useState<'notifications' | 'settings'>(focus === 'settings' ? 'settings' : 'notifications')
  const unread = visibleNotifications(state.notifications, new Date().toISOString()).some((n) => !n.read)
  return (
    <div className="page">
      <div className="toolbar">
        <div className="tabs" role="tablist">
          {(['notifications', 'settings'] as const).map((v) => (
            <button key={v} role="tab" aria-selected={view === v} className={view === v ? 'tab on' : 'tab'} onClick={() => setView(v)}>{v[0].toUpperCase() + v.slice(1)}</button>
          ))}
        </div>
        {view === 'notifications' && unread && <><span className="spacer" />
          <button className="btn ghost sm" onClick={() => update((d) => d.notifications.forEach((n) => { n.read = true }))}>Mark all read</button></>}
      </div>
      <div key={view} className="fade-in">{view === 'notifications' ? <Notifications /> : <Settings />}</div>
    </div>
  )
}

export { Notifications }
