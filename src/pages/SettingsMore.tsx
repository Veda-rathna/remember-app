// Settings: push notifications and the daily brief, Google Calendar, installing the app, planning hours.
import { useEffect, useState } from 'react'
import { canInstall, disablePush, enablePush, install, isInstalled, isIOS, onInstallChange, pushState } from '../lib/device'
import { api } from '../lib/sync'
import { Field, LineIcon, useApp } from '../ui'

const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export function NotifySettings() {
  const { state, update, toast } = useApp()
  const s = state.settings
  const [push, setPush] = useState<'unsupported' | 'denied' | 'on' | 'off' | 'busy'>('busy')
  useEffect(() => { void pushState().then(setPush) }, [])
  const turnOn = async () => {
    setPush('busy')
    const err = await enablePush().catch((e) => (e as Error).message)
    setPush(await pushState())
    toast(err ?? 'Notifications are on for this device')
  }
  const turnOff = async () => { setPush('busy'); await disablePush(); setPush(await pushState()); toast('Notifications off for this device') }
  const test = async () => { const r = await api.pushTest().catch(() => ({ sent: 0 })); toast(r.sent ? 'Test sent. It should arrive in a few seconds.' : 'Could not send. Turn notifications on first.') }
  return (
    <>
      <h3 className="sub-title">Notifications and daily brief</h3>
      <div className="card">
        <div className="setting-row">
          <span className="setting-text"><b>Alerts on this device</b>
            <small className="muted">{push === 'on' ? 'On. Reminders arrive even when Remember is closed.' : push === 'denied' ? 'Blocked in the browser. Allow notifications for this site in the browser settings.' : push === 'unsupported' ? (isIOS() ? 'On iPhone: tap Share, then Add to Home Screen, open Remember from there, and turn this on.' : 'This browser cannot receive notifications.') : 'Off. Turn on to get reminders, the morning brief and bill alerts on this phone or computer.'}</small>
          </span>
          {push === 'on' ? <span className="toolbar"><button className="btn ghost sm" onClick={test}>Send test</button><button className="btn ghost sm" onClick={turnOff}>Turn off</button></span>
            : <button className="btn primary sm" disabled={push === 'busy' || push === 'unsupported' || push === 'denied'} onClick={turnOn}>Turn on</button>}
        </div>
        <div className="grid3">
          <Field label="Morning brief" hint="Today's plan, overdue and bills this week">
            <span className="time-toggle"><input type="checkbox" aria-label="Morning brief on" checked={(s.briefMorning ?? '07:30') !== ''} onChange={(e) => update((d) => { d.settings.briefMorning = e.target.checked ? '07:30' : '' })} />
              <input type="time" value={s.briefMorning ?? '07:30'} disabled={(s.briefMorning ?? '07:30') === ''} onChange={(e) => e.target.value && update((d) => { d.settings.briefMorning = e.target.value })} /></span>
          </Field>
          <Field label="Evening nudge" hint="What is still left today (optional)">
            <span className="time-toggle"><input type="checkbox" aria-label="Evening nudge on" checked={!!s.briefEvening} onChange={(e) => update((d) => { d.settings.briefEvening = e.target.checked ? '20:30' : '' })} />
              <input type="time" value={s.briefEvening || '20:30'} disabled={!s.briefEvening} onChange={(e) => e.target.value && update((d) => { d.settings.briefEvening = e.target.value })} /></span>
          </Field>
          <Field label="Timed tasks: alert before (min)"><input type="number" min={0} max={240} value={s.leadMin ?? 15} onChange={(e) => update((d) => { d.settings.leadMin = Math.max(0, Math.min(240, Number(e.target.value) || 0)) })} /></Field>
        </div>
        <p className="hint">Alerts are checked every 15 minutes, in your time zone ({s.timezone ?? 'detecting'}). Nothing is sent between 10 PM and 7 AM except timed tasks you scheduled then.</p>
      </div>
    </>
  )
}

export function GoogleSettings() {
  const { google, setGoogle, toast, refresh } = useApp()
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (!google) api.googleStatus().then((g) => setGoogle?.(g)).catch(() => {}) }, [google, setGoogle])
  const sync = async () => {
    setBusy(true)
    try { const r = await api.googleSync(); if (r.changed) refresh?.(); toast(`Synced: ${r.pulled} from Google, ${r.pushed} sent, ${r.removed} removed`); setGoogle?.(await api.googleStatus()) }
    catch (e) { toast((e as Error).message) } finally { setBusy(false) }
  }
  const disconnect = async () => {
    if (!confirm('Stop syncing with Google Calendar? Tasks and events already copied stay where they are.')) return
    await api.googleDisconnect().catch(() => {})
    setGoogle?.(await api.googleStatus().catch(() => null))
    toast('Google Calendar disconnected')
  }
  return (
    <>
      <h3 className="sub-title">Google Calendar</h3>
      <div className="card">
        {!google ? <p className="muted small">Checking…</p> : !google.configured ? (
          <p className="muted small">Two-way sync is built in but not switched on for this website yet. It needs a Google sign-in key added to the server once. After that you can connect here.</p>
        ) : google.connected ? (
          <div className="setting-row">
            <span className="setting-text"><b>Connected{google.email ? ` as ${google.email}` : ''}</b>
              <small className="muted">{google.lastError ? google.lastError : google.lastSync ? `Last synced ${new Date(google.lastSync).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}` : 'Not synced yet'}. Timed tasks go to your Google Calendar, and Google events show here as tasks. Changes either side are kept in step every few minutes.</small>
            </span>
            <span className="toolbar"><button className="btn ghost sm" disabled={busy} onClick={sync}><LineIcon name="sync" size={16} /> {busy ? 'Syncing…' : 'Sync now'}</button><button className="btn ghost sm" onClick={disconnect}>Disconnect</button></span>
          </div>
        ) : (
          <div className="setting-row">
            <span className="setting-text"><b>Not connected</b><small className="muted">Connect to see Google events in Remember and your timed tasks in Google Calendar, both ways.</small></span>
            <a className="btn primary sm" href="/api/google/connect">Connect Google Calendar</a>
          </div>
        )}
      </div>
    </>
  )
}

export function AppSettings() {
  const { state, update } = useApp()
  const s = state.settings
  const [, force] = useState(0)
  useEffect(() => onInstallChange(() => force((n) => n + 1)), [])
  const days = s.workDays?.length ? s.workDays : [0, 1, 2, 3, 4, 5, 6]
  return (
    <>
      <h3 className="sub-title">App</h3>
      <div className="card">
        <div className="setting-row">
          <span className="setting-text"><b>{isInstalled() ? 'Installed on this device' : 'Install Remember'}</b>
            <small className="muted">{isInstalled() ? 'Opens like a normal app, works offline. Long-press the icon for shortcuts: Add task, Expense, Focus, Calendar.'
              : isIOS() ? 'In Safari tap Share, then Add to Home Screen.' : canInstall() ? 'Add it to your home screen: opens full screen, works offline, with quick shortcuts.' : 'Use the browser menu: Install app or Add to Home screen.'}
              {' '}Home-screen widgets are not possible for web apps; the shortcuts and notifications are the closest.</small>
          </span>
          {canInstall() && <button className="btn primary sm" onClick={() => void install()}><LineIcon name="download" size={16} /> Install</button>}
        </div>
      </div>
      <h3 className="sub-title">Planning</h3>
      <div className="card">
        <div className="grid3">
          <Field label="Day starts"><input type="time" value={s.workStart ?? '09:00'} onChange={(e) => e.target.value && update((d) => { d.settings.workStart = e.target.value })} /></Field>
          <Field label="Day ends"><input type="time" value={s.workEnd ?? '21:00'} onChange={(e) => e.target.value && update((d) => { d.settings.workEnd = e.target.value })} /></Field>
          <Field label="Gap between tasks (min)"><input type="number" min={0} max={120} value={s.gapMin ?? 10} onChange={(e) => update((d) => { d.settings.gapMin = Math.max(0, Math.min(120, Number(e.target.value) || 0)) })} /></Field>
        </div>
        <Field label="Days auto-plan may use">
          <div className="day-pick">{WD.map((l, i) => (
            <button key={i} type="button" aria-pressed={days.includes(i)} className={days.includes(i) ? 'day-btn on' : 'day-btn'}
              onClick={() => { const n = days.includes(i) ? days.filter((x) => x !== i) : [...days, i].sort(); if (n.length) update((d) => { d.settings.workDays = n.length === 7 ? undefined : n }) }}>{l}</button>
          ))}</div>
        </Field>
      </div>
    </>
  )
}
