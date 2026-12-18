import { useEffect, useRef, useState } from 'react'
import { agoText } from '../lib/offline'
import { addDays, nice, relative, today } from '../lib/dates'
import { uid, visibleNotifications } from '../lib/engine'
import { emptyState, validateImport } from '../lib/store'
import './wp3.css'
import { Empty, LineIcon, OffsetsInput, stagger, useApp, ask, tell } from '../ui'
import { ColorInput, Select } from '../inputs'
import { MoreMenu } from '../popover'
import { ExcelModal, PdfModal } from './ExportModals'
import { TemplateSettings } from './Templates'
import { AreaSettings } from '../AreaBits'
import { AppSettings, GoogleSettings, NotifySettings, PlanSettings, SHead, SRow } from './SettingsMore'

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
  const status = { saved: 'Saved', saving: 'Saving…', loading: 'Loading…', offline: 'Offline, changes wait on this device', error: 'Could not save, retrying soon' }[sync ?? 'saved']
  const restore = async (e: { currentTarget: HTMLInputElement }) => {
    const input = e.currentTarget
    const f = input.files?.[0]
    if (!f) return
    try {
      const s = validateImport(JSON.parse(await f.text()))
      if (await ask({ title: 'Restore this backup?', body: 'All current data in your account is replaced with the data in the file.', ok: 'Replace my data', danger: true })) { replace(s); toast('Backup restored') }
    } catch (err) { void tell('This file cannot be restored', (err as Error).message) }
    input.value = ''
  }
  return (
    <section className="page narrow settings-page">
      <SHead>Account</SHead>
      <div className="card st-card">
        <div className="st-row st-account">
          <div className="st-text">
            <span className="st-name">{user?.name || user?.email}</span>
            {user?.name && <span className="st-desc st-ellipsis" title={user.email}>{user.email}</span>}
            <span className={`st-desc sync-${sync ?? 'saved'}`}>{status} · synced {agoText(lastSynced, now)}</span>
          </div>
          <div className="st-ctl">
            <button className="btn ghost sm" disabled={syncing || sync === 'loading'} onClick={syncNow}>{syncing ? 'Syncing…' : 'Sync now'}</button>
            <button className="btn ghost sm" onClick={signOut}>Sign out</button>
          </div>
        </div>
      </div>

      <NotifySettings />
      <PlanSettings />

      <SHead>Money and reminders</SHead>
      <div className="card st-card">
        <SRow label="Currency" desc="Used for every amount" wide>
          <Select aria-label="Currency" value={state.settings.currency} onChange={(e) => update((d) => { d.settings.currency = e.target.value })}>
            {['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'AUD', 'CAD', 'LKR', 'MYR'].map((c) => <option key={c}>{c}</option>)}
          </Select>
        </SRow>
        <SRow label="Task reminders" desc="Days before the due date, e.g. 1 or 3, 1" wide>
          <OffsetsInput label="Task reminder days" value={state.settings.taskReminders} onChange={(v) => update((d) => { d.settings.taskReminders = v })} />
        </SRow>
        <SRow label="Bill reminders" desc="Days before a subscription renews, e.g. 7, 1" wide>
          <OffsetsInput label="Subscription reminder days" value={state.settings.subReminders} onChange={(v) => update((d) => { d.settings.subReminders = v })} />
        </SRow>
      </div>

      <AreaSettings />

      <SHead>Categories</SHead>
      <div className="card st-card">
        <div className="st-block">
          <ul className="st-chips">
            {state.categories.map((c) => (
              <li key={c.id} className="st-chip">
                <ColorInput value={c.color} label={`${c.name} colour`} onChange={(v) => update((d) => { d.categories.find((x) => x.id === c.id)!.color = v })} />
                <span className="st-chip-name">{c.name}</span>
                <button className="icon-btn" aria-label={`Remove ${c.name}`} onClick={() => update((d) => { d.categories = d.categories.filter((x) => x.id !== c.id) })}><LineIcon name="close" size={16} /></button>
              </li>
            ))}
          </ul>
        </div>
        <form className="st-block st-add" onSubmit={(e) => { e.preventDefault(); if (!newCat.trim()) return; update((d) => { d.categories.push({ id: uid(), name: newCat.trim(), color: '#4c78a8' }) }); setNewCat('') }}>
          <input value={newCat} onChange={(e) => setNewCat(e.target.value)} placeholder="New category" aria-label="New category" />
          <button type="submit" className="btn ghost" disabled={!newCat.trim()}>Add</button>
        </form>
      </div>

      <TemplateSettings />
      <GoogleSettings />
      <AppSettings />

      <SHead>Backup</SHead>
      <div className="card st-card">
        <div className="st-block">
          <p className="st-desc">Your data is saved in your account. You can also keep a copy{state.settings.lastBackup ? ` (last one: ${nice(state.settings.lastBackup, true)})` : ''}. Only the backup file can be restored.</p>
          <div className="st-grid">
            <button className="btn primary" onClick={exportJson}>Download backup</button>
            <button className="btn ghost" onClick={() => setExp('excel')}>Download Excel</button>
            <button className="btn ghost" onClick={() => setExp('pdf')}>Download PDF</button>
            <button className="btn ghost" onClick={() => file.current?.click()}>Restore from file</button>
          </div>
          <input ref={file} type="file" accept="application/json" hidden onChange={(e) => void restore(e)} />
        </div>
        <SRow label="Backup reminder" desc="How often to remind you to download a copy" wide>
          <Select aria-label="Backup reminder" value={String(state.settings.backupEvery ?? 30)} onChange={(e) => update((d) => { d.settings.backupEvery = Number(e.target.value) })}>
            <option value="14">Every 2 weeks</option>
            <option value="30">Monthly</option>
            <option value="90">Every 3 months</option>
            <option value="0">Never</option>
          </Select>
        </SRow>
        <SRow label="Erase all data" desc="Removes everything on every device. This cannot be undone." className="st-btns st-danger">
          <button className="btn danger ghost sm" onClick={async () => { if (await ask({ title: 'Erase all data?', body: 'Everything in your account is erased, on every device. This cannot be undone. Download a backup first if you may need it.', ok: 'Erase everything', danger: true })) { replace(emptyState()); toast('All data erased') } }}>Erase</button>
        </SRow>
      </div>
      {exp === 'excel' && <ExcelModal onClose={() => setExp(null)} />}
      {exp === 'pdf' && <PdfModal onClose={() => setExp(null)} />}
      <p className="st-foot"><span>Remember · signed in as&nbsp;</span><span className="st-ellipsis">{user?.email}</span><span>&nbsp;· {addDays(today(), 0)}</span></p>
    </section>
  )
}

/** Notifications page, opened from the bell. */
export function NotificationsPage() {
  const { state, update } = useApp()
  const unread = visibleNotifications(state.notifications, new Date().toISOString()).filter((n) => !n.read).length
  return (
    <div className="page narrow">
      {unread > 0 && <div className="toolbar notif-tools"><span className="notif-count">{unread} unread</span><span className="spacer" />
        <button className="btn ghost sm" onClick={() => update((d) => d.notifications.forEach((n) => { n.read = true }))}>Mark all read</button>
      </div>}
      <Notifications />
    </div>
  )
}

export { Notifications }
