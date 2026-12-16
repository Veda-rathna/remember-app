// Settings: push notifications and the daily brief, Google Calendar, installing the app, planning hours.
import { useEffect, useState } from 'react'
import { canInstall, disablePush, enablePush, install, isInstalled, isIOS, onInstallChange, pushState } from '../lib/device'
import { api, type GooglePreview } from '../lib/sync'
import { Field, LineIcon, Modal, useApp, ask } from '../ui'
import { ratioLine } from '../lib/estimates'
import { NumberInput, Select, TimeInput } from '../inputs'

const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export function NotifySettings() {
  const { state, update, toast } = useApp()
  const s = state.settings
  const [push, setPush] = useState<'unsupported' | 'denied' | 'on' | 'off' | 'busy'>('busy')
  useEffect(() => { void pushState().then(setPush) }, [])
  const turnOn = async () => {
    // the browser's own permission box cannot be drawn by the app, so explain it first
    if (Notification.permission === 'default' && !(await ask({
      title: 'Turn on alerts for this device?',
      body: <>
        <p>Remember sends reminders, the morning brief and bill alerts, even when the app is closed.</p>
        <p>Next, your browser shows its own small box asking to allow notifications for this site. Choose <b>Allow</b>. This is asked only once.</p>
      </>,
      ok: 'Continue',
      cancel: 'Not now',
    }))) return
    setPush('busy')
    const err = await enablePush().catch((e) => (e as Error).message)
    setPush(await pushState())
    toast(err ?? 'Notifications are on for this device')
  }
  const turnOff = async () => { setPush('busy'); await disablePush(); setPush(await pushState()); toast('Notifications off for this device') }
  const test = async () => { if (!navigator.onLine) { toast('You are offline. Try again when you are back online.'); return }
    const r = await api.pushTest().catch(() => ({ sent: 0 })); toast(r.sent ? 'Test sent. It should arrive in a few seconds.' : 'Could not send. Turn notifications on first.') }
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
              <TimeInput label="Morning brief time" value={s.briefMorning || '07:30'} disabled={(s.briefMorning ?? '07:30') === ''} onChange={(v) => v && update((d) => { d.settings.briefMorning = v })} /></span>
          </Field>
          <Field label="Money in the summary" hint="Money left this month in the morning brief">
            <span className="time-toggle"><input type="checkbox" aria-label="Show money in the morning summary" checked={s.briefMoney !== false} onChange={(e) => update((d) => { d.settings.briefMoney = e.target.checked })} />
              <span>Show money in the morning summary</span></span>
          </Field>
          <Field label="Evening nudge" hint="What is still left today (optional)">
            <span className="time-toggle"><input type="checkbox" aria-label="Evening nudge on" checked={!!s.briefEvening} onChange={(e) => update((d) => { d.settings.briefEvening = e.target.checked ? '20:30' : '' })} />
              <TimeInput label="Evening nudge time" value={s.briefEvening || '20:30'} disabled={!s.briefEvening} onChange={(v) => v && update((d) => { d.settings.briefEvening = v })} /></span>
          </Field>
          <Field label="Finish tasks this many days before the deadline"><NumberInput min={0} max={30} unit="days" value={s.bufferDays ?? 2} onChange={(v) => update((d) => { d.settings.bufferDays = v ?? 0 })} /></Field>
          <Field label="Timed tasks: alert before"><NumberInput min={0} max={240} step={5} unit="min" value={s.leadMin ?? 15} onChange={(v) => update((d) => { d.settings.leadMin = v ?? 0 })} /></Field>
        </div>
        <p className="hint">Alerts are checked every 15 minutes, in your time zone ({s.timezone ?? 'detecting'}). Nothing is sent between 10 PM and 7 AM except timed tasks you scheduled then.</p>
      </div>
    </>
  )
}

const when = (iso: string) => new Date(iso).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`

function TitleList({ titles }: { titles: string[] }) {
  if (!titles.length) return null
  const shown = titles.slice(0, 8)
  return (
    <ul className="gsync-list">
      {shown.map((t, i) => <li key={i}>{t}</li>)}
      {titles.length > shown.length && <li className="muted">and {titles.length - shown.length} more</li>}
    </ul>
  )
}

/** Shows exactly what the first (or next) sync will do, and starts it only when the person says so. */
function PreviewDialog({ onClose, onStarted }: { onClose: () => void; onStarted: () => void }) {
  const { toast, refresh } = useApp()
  const [pv, setPv] = useState<GooglePreview | null>(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { api.googlePreview().then(setPv).catch((e) => setErr((e as Error).message)) }, [])
  const start = async () => {
    if (!pv) return
    setBusy(true)
    try {
      const r = await api.googleStart(pv.toGoogle.create)
      if (r.changed) refresh?.()
      toast(r.paused ?? `Sync started: ${r.pushed} sent to Google, ${r.pulled} copied into Remember`)
      onStarted()
    } catch (e) { toast((e as Error).message) } finally { setBusy(false) }
  }
  const g = pv?.toGoogle, f = pv?.fromGoogle
  const nothing = !!pv && !g!.create && !g!.update && !g!.remove && !g!.move && !f!.add && !f!.update
  return (
    <Modal title="Check before syncing" onClose={onClose}
      footer={<><button className="btn ghost" onClick={onClose}>Not now</button><button className="btn primary" disabled={!pv || busy || pv.needsReconnect} onClick={start}>{busy ? 'Starting…' : 'Start sync'}</button></>}>
      {err ? <p className="warn-text">{err}</p> : !pv ? <p className="muted">Working out what would change. Nothing is changed yet…</p> : (
        <div className="gsync-preview">
          {pv.needsReconnect && <p className="warn-text">Connect Google Calendar again first, so Remember can use its own separate calendar.</p>}
          <section>
            <h4>To Google, in a separate calendar named “{pv.calendar}”</h4>
            <p className="muted small">Your main calendar is not written to. To get rid of everything later, use Remove from Google, or delete the “{pv.calendar}” calendar in Google.</p>
            <p><b>{plural(g!.create, 'new event')}</b>{g!.update ? `, ${plural(g!.update, 'change')}` : ''}{g!.remove ? `, ${plural(g!.remove, 'removal')}` : ''}{g!.move ? `, ${plural(g!.move, 'event')} moved out of your main calendar` : ''}</p>
            <TitleList titles={g!.titles} />
          </section>
          <section>
            <h4>Into Remember, from your main Google calendar</h4>
            <p><b>{plural(f!.add, 'event')}</b> copied as tasks{f!.update ? `, ${plural(f!.update, 'update')}` : ''}</p>
            <TitleList titles={f!.titles} />
          </section>
          <p className="muted small">Sample data is never sent. Only tasks with a time are sent. {nothing ? 'Right now nothing needs to change.' : 'If something looks wrong, press Not now and fix it in Remember first.'}</p>
        </div>
      )}
    </Modal>
  )
}

function RemoveDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { state, toast, refresh } = useApp()
  const copied = state.tasks.filter((t) => t.source === 'google').length
  const [tasks, setTasks] = useState(false)
  const [busy, setBusy] = useState(false)
  const go = async () => {
    setBusy(true)
    try {
      const r = await api.googleRemove(tasks)
      if (r.tasks) refresh?.()
      toast(`Removed ${plural(r.removed, 'event')} from Google${r.tasks ? ` and ${plural(r.tasks, 'copied task')} from Remember` : ''}. Sync is stopped.`)
      onDone()
    } catch (e) { toast((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <Modal title="Remove from Google Calendar" onClose={onClose}
      footer={<><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn danger" disabled={busy} onClick={go}>{busy ? 'Removing…' : 'Remove'}</button></>}>
      <p>This deletes every event Remember added to your Google Calendar: the separate “Remember” calendar, and anything it put in your main calendar before. Your own Google events are not touched.</p>
      <p className="muted small">Sync stops afterwards. Your tasks stay in Remember, and you can start syncing again any time.</p>
      {copied > 0 && <label className="check"><input type="checkbox" checked={tasks} onChange={(e) => setTasks(e.target.checked)} /> Also remove the {plural(copied, 'event')} copied from Google into Remember</label>}
    </Modal>
  )
}

export function GoogleSettings() {
  const { google, setGoogle, toast, refresh } = useApp()
  const [busy, setBusy] = useState(false)
  const [dialog, setDialog] = useState<'' | 'preview' | 'remove'>('')
  useEffect(() => { if (!google) api.googleStatus().then((g) => setGoogle?.(g)).catch(() => {}) }, [google, setGoogle])
  const reload = async () => setGoogle?.(await api.googleStatus().catch(() => null))
  const act = async (f: () => Promise<string>) => {
    setBusy(true)
    try { toast(await f()) } catch (e) { toast((e as Error).message) } finally { setBusy(false); void reload() }
  }
  const sync = () => act(async () => { const r = await api.googleSync() as Awaited<ReturnType<typeof api.googleSync>> & { paused?: string }; if (r.changed) refresh?.(); return r.paused ?? `Synced: ${r.pulled} from Google, ${r.pushed} sent, ${r.removed} removed` })
  const pause = () => act(async () => { await api.googlePause(); return 'Google sync paused' })
  const undo = async () => {
    if (!(await ask({ title: 'Undo the last sync?', body: 'Its changes are taken back in Google and in Remember, and sync is paused so you can check things.', ok: 'Undo sync' }))) return
    void act(async () => { const r = await api.googleUndo(); if (r.local) refresh?.(); return `Undone: ${plural(r.google, 'change')} in Google, ${plural(r.local, 'task')} in Remember. Sync is paused.` })
  }
  const disconnect = async () => {
    if (!(await ask({ title: 'Disconnect Google Calendar?', body: 'Events already in Google stay there. To delete them, use Remove from Google first.', ok: 'Disconnect', danger: true }))) return
    await api.googleDisconnect().catch(() => {})
    await reload()
    toast('Google Calendar disconnected')
  }
  const mode = google?.mode ?? 'on'
  const last = google?.last
  const state = !google ? '' : google.lastError ? google.lastError
    : mode === 'review' ? 'Waiting for you to check what will sync.'
    : mode === 'paused' ? 'Paused. Nothing is synced until you start it again.'
    : google.lastSync ? `Last synced ${when(google.lastSync)}.` : 'Not synced yet.'
  return (
    <>
      <h3 className="sub-title">Google Calendar</h3>
      <div className="card">
        {!google ? <p className="muted small">Checking…</p> : !google.configured ? (
          <p className="muted small">Two-way sync is built in but not switched on for this website yet. It needs a Google sign-in key added to the server once. After that you can connect here.</p>
        ) : google.connected ? (
          <div className="gsync">
            <div className="setting-row">
              <span className="setting-text"><b>Connected{google.email ? ` as ${google.email}` : ''}</b>
                <small className={google.lastError ? 'warn-text' : 'muted'}>{state}</small>
                <small className="muted">Timed tasks go to a separate “{google.calendar ?? 'Remember'}” calendar in Google. Events in your main calendar show here as tasks.</small>
              </span>
            </div>
            {google.needsReconnect && (
              <div className="setting-row">
                <span className="setting-text"><b>One more permission needed</b><small className="muted">Connect again so Remember can keep its events in their own calendar instead of your main one.</small></span>
                <a className="btn primary sm" href="/api/google/connect">Connect again</a>
              </div>
            )}
            <div className="toolbar gsync-actions">
              {mode === 'on' ? <>
                <button className="btn ghost sm" disabled={busy} onClick={sync}><LineIcon name="sync" size={16} /> {busy ? 'Working…' : 'Sync now'}</button>
                <button className="btn ghost sm" disabled={busy} onClick={pause}><LineIcon name="pause" size={16} /> Pause</button>
              </> : <button className="btn primary sm" disabled={busy || !!google.needsReconnect} onClick={() => setDialog('preview')}>{mode === 'review' ? 'Check and start sync' : 'Check and resume'}</button>}
              {last && !last.undone && <button className="btn ghost sm" disabled={busy} onClick={undo}><LineIcon name="undo" size={16} /> Undo last sync</button>}
              <button className="btn ghost sm" disabled={busy} onClick={() => setDialog('remove')}><LineIcon name="close" size={16} /> Remove from Google</button>
              <button className="btn ghost sm" disabled={busy} onClick={disconnect}>Disconnect</button>
            </div>
            {last && !last.undone && <p className="hint">Last sync with changes, {when(last.at)}: {last.summary.pushed} sent, {last.summary.removed} removed in Google, {last.summary.pulled} changed in Remember.</p>}
          </div>
        ) : (
          <div className="setting-row">
            <span className="setting-text"><b>Not connected</b><small className="muted">Connect to see Google events in Remember, and your timed tasks in their own “Remember” calendar in Google. You see everything before the first sync.</small></span>
            <button className="btn primary sm" onClick={async () => {
              if (await ask({
                title: 'Connect Google Calendar',
                body: <>
                  <p>You are taken to Google's own sign-in page. Pick your account and allow Remember to use its own calendar. Then Google sends you back here.</p>
                  <p>Nothing is synced until you check the list and start it yourself.</p>
                </>,
                ok: 'Go to Google',
              })) window.location.assign('/api/google/connect')
            }}>Connect Google Calendar</button>
          </div>
        )}
      </div>
      {dialog === 'preview' && <PreviewDialog onClose={() => setDialog('')} onStarted={() => { setDialog(''); void reload() }} />}
      {dialog === 'remove' && <RemoveDialog onClose={() => setDialog('')} onDone={() => { setDialog(''); void reload() }} />}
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
          <span className="setting-text"><b>Quick guide</b><small className="muted">A short tour of what Remember can do.</small></span>
          <button className="btn ghost sm" onClick={() => { update((d) => { d.settings.guideDone = false; d.settings.guideStep = 0 }); window.dispatchEvent(new CustomEvent('remember:guide')) }}>Show the guide again</button>
        </div>
        <div className="setting-row">
          <span className="setting-text"><b>{isInstalled() ? 'Installed on this device' : 'Install Remember'}</b>
            <small className="muted">{isInstalled() ? 'Opens like a normal app, works offline. Long-press the icon for shortcuts: Add task, Expense, Focus, Calendar.'
              : isIOS() ? 'In Safari tap Share, then Add to Home Screen.' : canInstall() ? 'Add it to your home screen: opens full screen, works offline, with quick shortcuts.' : 'Use the browser menu: Install app or Add to Home screen.'}
              {' '}Home-screen widgets are not possible for web apps; the shortcuts and notifications are the closest.</small>
          </span>
          {canInstall() && <button className="btn primary sm" onClick={async () => {
            if (await ask({ title: 'Install Remember on this device?', body: <p>It opens in its own window, works offline and gets a home screen icon. Next, your browser shows its own small box to confirm. Choose <b>Install</b>.</p>, ok: 'Continue', cancel: 'Not now' })) void install()
          }}><LineIcon name="download" size={16} /> Install</button>}
        </div>
      </div>
      <h3 className="sub-title">Net worth</h3>
      <div className="card">
        <label className="check"><input type="checkbox" checked={s.netWorthDepreciation !== false} onChange={(e) => update((d) => { d.settings.netWorthDepreciation = e.target.checked })} /> Estimate asset values as they age</label>
      </div>
      <h3 className="sub-title">Life areas</h3>
      <div className="card">
        <label className="check"><input type="checkbox" checked={s.areaNudge !== false} onChange={(e) => update((d) => { d.settings.areaNudge = e.target.checked })} /> Nudge me about neglected life areas</label>
      </div>
      <h3 className="sub-title">Reports</h3>
      <div className="card">
        <label className="check"><input type="checkbox" checked={s.monthReport !== false} onChange={(e) => update((d) => { d.settings.monthReport = e.target.checked })} /> Send me a monthly review on the 1st</label>
      </div>
      <h3 className="sub-title">Auto-plan</h3>
      <div className="card">
        <label className="check"><input type="checkbox" checked={!!s.estimatePad} onChange={(e) => update((d) => { d.settings.estimatePad = e.target.checked })} /> Stretch Auto-plan lengths by how long tasks really take</label>
        {ratioLine(state) && <small className="muted">{ratioLine(state)}</small>}
      </div>
      <h3 className="sub-title">Voice</h3>
      <div className="card">
        <Field label="Voice language" hint="Used by the mic when you add things by speaking. Tamil is typed in as a plain task.">
          <Select value={s.voiceLang ?? 'en-IN'} onChange={(e) => update((d) => { d.settings.voiceLang = e.target.value })}>
            <option value="en-IN">English (India)</option>
            <option value="ta-IN">Tamil</option>
          </Select>
        </Field>
      </div>
      <h3 className="sub-title">Planning</h3>
      <div className="card">
        <div className="grid3">
          <Field label="Day starts"><TimeInput value={s.workStart ?? '09:00'} onChange={(v) => v && update((d) => { d.settings.workStart = v })} /></Field>
          <Field label="Day ends"><TimeInput value={s.workEnd ?? '21:00'} onChange={(v) => v && update((d) => { d.settings.workEnd = v })} /></Field>
          <Field label="Gap between tasks"><NumberInput min={0} max={120} step={5} unit="min" value={s.gapMin ?? 10} onChange={(v) => update((d) => { d.settings.gapMin = v ?? 0 })} /></Field>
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
