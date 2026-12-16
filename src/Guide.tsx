// The first-run guide: a short sheet shown once after sign-up, and again from Settings.
import { useEffect, useRef, useState } from 'react'
import { AREAS, isEmptyAccount } from './lib/guide'
import { canInstall, enablePush, install, isAndroid, isInstalled, isIOS, onInstallChange, pushState, pushSupported } from './lib/device'
import { sampleState } from './lib/store'
import { LazyQuickAdd } from './QuickLazy'
import { Layer, LineIcon, ask, useApp, useDialog, useExitAnimation } from './ui'
import './Guide.css'

const STEPS = 4
const count = (s: { tasks: unknown[]; assets: unknown[]; subscriptions: unknown[]; incomes: unknown[]; manualExpenses: unknown[] }) =>
  s.tasks.length + s.assets.length + s.subscriptions.length + s.incomes.length + s.manualExpenses.length

export default function Guide({ onClose }: { onClose: () => void }) {
  const { state, update, replace } = useApp()
  const ref = useRef<HTMLDivElement>(null)
  const back = useRef<HTMLDivElement>(null)
  useDialog(ref, onClose)
  useExitAnimation(back)
  const step = Math.min(STEPS - 1, Math.max(0, state.settings.guideStep ?? 0))
  const go = (n: number) => update((d) => { d.settings.guideStep = Math.min(STEPS - 1, Math.max(0, n)) })
  const finish = () => { update((d) => { d.settings.guideDone = true }); onClose() }
  const trySample = () => {
    const s = sampleState()
    s.settings.guideDone = false
    s.settings.guideStep = 1
    replace(s)
  }
  return (
    <Layer>
      <div className="backdrop guide-back" ref={back}>
        <div className="sheet guide-sheet" role="dialog" aria-modal="true" aria-label="Quick guide" ref={ref} tabIndex={-1}>
          <div className="guide-top">
            <span className="guide-dots" role="img" aria-label={`Step ${step + 1} of ${STEPS}`}>{Array.from({ length: STEPS }, (_, i) => <i key={i} className={i === step ? 'on' : i < step ? 'done' : ''} />)}</span>
            <button className="linklike guide-skip" onClick={finish}>Skip</button>
          </div>
          <div className="guide-body" key={step}>
            {step === 0 && (
              <>
                <h2>Welcome to Remember</h2>
                <p>Tasks, bills, habits, money and renewals in one place. Remember reminds you before things are due.</p>
                <div className="guide-actions">
                  {isEmptyAccount(state) && <button className="btn ghost" onClick={trySample}>Try with sample data</button>}
                  <button className="btn primary" onClick={() => go(1)}>Start fresh</button>
                </div>
              </>
            )}
            {step === 1 && <Areas />}
            {step === 2 && <First onNext={() => go(3)} />}
            {step === 3 && <Reminders />}
          </div>
          <div className="guide-nav">
            <button className="btn ghost" disabled={step === 0} onClick={() => go(step - 1)}>Back</button>
            {step === STEPS - 1 ? <button className="btn primary" onClick={finish}>Done</button> : step > 0 && <button className="btn primary" onClick={() => go(step + 1)}>Next</button>}
          </div>
        </div>
      </div>
    </Layer>
  )
}

function Areas() {
  const { state, update } = useApp()
  const on = state.settings.areas ?? []
  const toggle = (id: string) => update((d) => { const a = d.settings.areas ?? []; d.settings.areas = a.includes(id) ? a.filter((x) => x !== id) : [...a, id] })
  return (
    <>
      <h2>What do you want to keep track of?</h2>
      <p className="muted">Pick any. Nothing is hidden, you can use everything later.</p>
      <div className="guide-areas">
        {AREAS.map((a) => (
          <label key={a.id} className={on.includes(a.id) ? 'guide-area on' : 'guide-area'}>
            <input type="checkbox" checked={on.includes(a.id)} onChange={() => toggle(a.id)} />
            <span className="guide-box" aria-hidden>{on.includes(a.id) && <LineIcon name="check" size={16} />}</span>
            <span><b>{a.label}</b><small>{a.hint}</small></span>
          </label>
        ))}
      </div>
    </>
  )
}

function First({ onNext }: { onNext: () => void }) {
  const { state } = useApp()
  const base = useRef(count(state))
  useEffect(() => { if (count(state) > base.current) onNext() }, [state]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <h2>Add your first thing</h2>
      <p className="muted">Type it in plain words and press Enter. Try: Pay rent 15k on 5th every month, or Gym 6am daily</p>
      <LazyQuickAdd compact />
      <p><button className="linklike guide-skip" onClick={onNext}>Skip this</button></p>
    </>
  )
}

function Reminders() {
  const { toast } = useApp()
  const [push, setPush] = useState<'unsupported' | 'denied' | 'on' | 'off' | 'busy'>('busy')
  const [, force] = useState(0)
  useEffect(() => { void pushState().then(setPush) }, [])
  useEffect(() => onInstallChange(() => force((n) => n + 1)), [])
  const turnOn = async () => {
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
  return (
    <>
      <h2>Get reminders</h2>
      <p>Remember can nudge you on this device before a bill, renewal or task is due, even when the app is closed.</p>
      <div className="guide-actions">
        {push === 'on' ? <span className="muted">Reminders are on for this device.</span>
          : pushSupported() ? <button className="btn primary" disabled={push === 'busy' || push === 'denied'} onClick={turnOn}><LineIcon name="bell" size={18} /> Turn on reminders</button>
            : <span className="muted">{isIOS() ? 'On iPhone: tap Share, then Add to Home Screen, open Remember from there, and turn reminders on in Settings.' : 'This browser cannot send reminders.'}</span>}
        {push === 'denied' && <span className="muted">Blocked in the browser. Allow notifications for this site in the browser settings.</span>}
      </div>
      {isAndroid() && !isIOS() && (
        <div className="guide-install">
          <p>Install Remember on your home screen, then long-press its icon for quick actions like Add expense.</p>
          {isInstalled() ? <span className="muted">Installed on this device.</span> : canInstall() && <button className="btn ghost" onClick={async () => {
            if (await ask({ title: 'Install Remember on this device?', body: <p>It opens in its own window, works offline and gets a home screen icon. Next, your browser shows its own small box to confirm. Choose <b>Install</b>.</p>, ok: 'Continue', cancel: 'Not now' })) void install()
          }}><LineIcon name="download" size={16} /> Install</button>}
        </div>
      )}
    </>
  )
}
