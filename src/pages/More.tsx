import { useEffect, useRef, useState } from 'react'
import { agoText } from '../lib/offline'
import { addDays, nice, relative, today } from '../lib/dates'
import { uid, visibleNotifications } from '../lib/engine'
import { emptyState, validateImport } from '../lib/store'
import { Empty, Field, LineIcon, OffsetsInput, stagger, useApp, ask, tell } from '../ui'
import { ColorInput, Select } from '../inputs'
import { MoreMenu } from '../popover'
import { ExcelModal, PdfModal } from './ExportModals'
import { TemplateSettings } from './Templates'
import { AreaSettings } from '../AreaBits'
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
  const markRead = (id: string) => update((d) => { d.notifications.find((x) => x.id === id)!.read = true })
  const openItem = (n: (typeof list)[number]) => {
    markRead(n.id)
    const kind = n.ref.kind
    const focus = kind === 'maintenance' ? state.schedules.find((s) => s.id === n.ref.id)?.assetId : n.ref.id
    go(kind === 'backup' ? 'settings' : kind === 'task' ? 'tasks' : kind === 'subscription' || kind === 'income' || kind === 'budget' ? 'money' : 'assets', focus)
  }
  const shown = list.slice(0, 60)
  const groups = [['New', shown.filter((n) => !n.read)], ['Earlier', shown.filter((n) => n.read)]] as const
  let k = 0
  return (
    <section>
      {list.length === 0 ? <Empty place="notifications" /> : groups.map(([title, items]) => items.length > 0 && (
        <div key={title} className="notif-group">
          <h2 className="section-title">{title}</h2>
          <ul className="list">
            {items.map((n) => (
              <li key={n.id} className={`row notif-row ${n.read ? 'read' : 'unread'} enter`} style={stagger(k++)} onClick={() => openItem(n)}>
                <button type="button" className="row-main linklike">
                  <span className="row-title">{!n.read && <><span className="notif-dot" aria-hidden="true" /><span className="sr-only">Unread: </span></>}{n.title}</span>
                  <span className="row-sub">{n.body}{n.createdAt.slice(0, 10) !== today() ? ` · ${relative(n.createdAt.slice(0, 10))}` : ''}</span>
                </button>
                <MoreMenu label={`More for ${n.title}`} items={[
                  { label: 'Snooze 1 hour', icon: 'clock', onClick: () => snooze(n.id, 1) },
                  { label: 'Snooze until tomorrow', icon: 'calendar', onClick: () => snooze(n.id, 24) },
                  { label: 'Mark read', icon: 'check', onClick: () => markRead(n.id), hidden: n.read },
                ]} />
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  )
}

export function Settings() {
  const { state, update, replace, toast, user, sync, signOut, lastSynced, refresh } = useApp()
  const [now, setNow] = useState(Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 60_000); return () => clearInterval(t) }, [])
  const [syncing, setSyncing] = useState(false)
  const syncNow = async () => { setSyncing(true); try { await refresh?.() } finally { setSyncing(false) } }
  const file = useRef<HTMLInputElement>(null)
  const [newCat, setNewCat] = useState('')
  const [exp, setExp] = useState<'excel' | 'pdf' | null>(null)
  const exportJson = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `remember-backup-${today()}.json`
    a.click()
    URL.revokeObjectURL(a.href)
    update((d) => { d.settings.lastBackup = today(); d.settings.lastExport = today() })
  }
  return (
    <section className="page">
      <h2 className="section-title">Account</h2>
      <div className="card account-card">
        <div className="account-who">
          <b>{user?.name || user?.email}</b>
          {user?.name && <span className="muted">{user.email}</span>}
          <span className={`sync-line sync-${sync}`}>{{ saved: 'All changes saved to your account', saving: 'Saving changes…', loading: 'Loading…', offline: 'Offline: changes are kept on this device and saved when you are back online', error: 'Could not save. Retrying shortly.' }[sync ?? 'saved']}</span>
          <span className="muted">Last synced {agoText(lastSynced, now)}</span>
        </div>
        <span className="account-actions">
          <button className="btn ghost" disabled={syncing || sync === 'loading'} onClick={syncNow}>{syncing ? 'Syncing…' : 'Sync now'}</button>
          <button className="btn ghost" onClick={signOut}>Sign out</button>
        </span>
      </div>

      <NotifySettings />
      <GoogleSettings />
      <AppSettings />
      <AreaSettings />
      <TemplateSettings />

      <h2 className="section-title">General</h2>
      <div className="card">
        <div className="grid2">
          <Field label="Currency">
            <Select value={state.settings.currency} onChange={(e) => update((d) => { d.settings.currency = e.target.value })}>
              {['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'AUD', 'CAD', 'LKR', 'MYR'].map((c) => <option key={c}>{c}</option>)}
            </Select>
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
              <ColorInput value={c.color} label={`${c.name} colour`} onChange={(v) => update((d) => { d.categories.find((x) => x.id === c.id)!.color = v })} />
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
          <button className="btn ghost" onClick={() => setExp('excel')}>Download Excel</button>
          <button className="btn ghost" onClick={() => setExp('pdf')}>Download PDF report</button>
          <button className="btn ghost" onClick={() => file.current?.click()}>Restore from file</button>
          <input ref={file} type="file" accept="application/json" hidden onChange={async (e) => {
            const f = e.target.files?.[0]
            if (!f) return
            try {
              const s = validateImport(JSON.parse(await f.text()))
              if (await ask({ title: 'Restore this backup?', body: 'All current data in your account is replaced with the data in the file.', ok: 'Replace my data', danger: true })) { replace(s); toast('Backup restored') }
            } catch (err) { void tell('This file cannot be restored', (err as Error).message) }
            e.target.value = ''
          }} />
          <span className="spacer" />
          <button className="btn danger ghost" onClick={async () => { if (await ask({ title: 'Erase all data?', body: 'Everything in your account is erased, on every device. This cannot be undone. Download a backup first if you may need it.', ok: 'Erase everything', danger: true })) { replace(emptyState()); toast('All data erased') } }}>Erase all data</button>
        </div>
        <p className="muted">Excel and PDF files are made on this device. To restore later, use Download backup (JSON).</p>
        <Field label="Remind me to back up">
          <Select value={String(state.settings.backupEvery ?? 30)} onChange={(e) => update((d) => { d.settings.backupEvery = Number(e.target.value) })}>
            <option value="14">Every 2 weeks</option>
            <option value="30">Monthly</option>
            <option value="90">Every 3 months</option>
            <option value="0">Never</option>
          </Select>
        </Field>
      </div>
      {exp === 'excel' && <ExcelModal onClose={() => setExp(null)} />}
      {exp === 'pdf' && <PdfModal onClose={() => setExp(null)} />}
      <p className="hint">Remember · signed in as {user?.email} · {addDays(today(), 0)}</p>
    </section>
  )
}

/** Notifications page, opened from the bell. */
export function NotificationsPage() {
  const { state, update } = useApp()
  const unread = visibleNotifications(state.notifications, new Date().toISOString()).filter((n) => !n.read).length
  return (
    <div className="page">
      {unread > 0 && <div className="toolbar notif-tools"><span className="notif-count">{unread} unread</span><span className="spacer" />
        <button className="btn ghost sm" onClick={() => update((d) => d.notifications.forEach((n) => { n.read = true }))}>Mark all read</button>
      </div>}
      <Notifications />
    </div>
  )
}

export { Notifications }
