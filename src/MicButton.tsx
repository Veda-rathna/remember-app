// The mic button. The speech code (voice.tsx) is only downloaded when the button is first tapped.
import { useEffect, useRef, useState } from 'react'
import { LineIcon, tell, useApp } from './ui'

/** Hidden while offline: speech needs the network. */
function useOnline() {
  const [on, setOn] = useState(() => navigator.onLine)
  useEffect(() => {
    const f = () => setOn(navigator.onLine)
    window.addEventListener('online', f); window.addEventListener('offline', f)
    return () => { window.removeEventListener('online', f); window.removeEventListener('offline', f) }
  }, [])
  return on
}

export function MicButton({ onText, onFallback, autoStart, label = 'Speak' }: {
  /** words heard so far */
  onText: (text: string) => void
  /** speech is not available here: focus the text box */
  onFallback?: () => void
  autoStart?: boolean
  label?: string
}) {
  const { state } = useApp()
  const online = useOnline()
  const [listening, setListening] = useState(false)
  const [hint, setHint] = useState('')
  const ctl = useRef<{ stop: () => void } | null>(null)
  const lang = state.settings.voiceLang ?? 'en-IN'
  const textRef = useRef(onText)
  textRef.current = onText

  const start = async () => {
    setHint('')
    const v = await import('./voice')
    if (!v.supported()) { setHint('Use the mic key on your keyboard to speak'); onFallback?.(); return }
    if (!(await v.explain())) return
    setListening(true)
    ctl.current = v.listen({
      lang,
      onText: (t) => textRef.current(t),
      onEnd: () => { setListening(false); ctl.current = null },
      onProblem: (p) => {
        if (p === 'quiet') setHint("Didn't catch that, try again")
        else if (p === 'denied') void tell('Microphone is blocked', 'To use your voice, allow the microphone for this site: open the site settings in your browser (the lock or tune icon next to the address), set Microphone to Allow, then try again.')
        else setHint('Voice entry did not work. You can type instead.')
      },
    })
  }
  const toggle = () => { if (listening) ctl.current?.stop(); else void start() }
  const go = useRef(start)
  go.current = start
  useEffect(() => { if (autoStart) void go.current() }, [autoStart])
  useEffect(() => () => ctl.current?.stop(), [])

  if (!online) return null
  return (
    <span className="mic-wrap">
      <button type="button" className={listening ? 'mic-btn on' : 'mic-btn'} onClick={toggle} aria-pressed={listening} aria-label={listening ? 'Stop listening' : label}>
        <LineIcon name={listening ? 'stop' : 'mic'} size={20} />
      </button>
      {listening && <span className="mic-state" role="status">Listening… <button type="button" className="linklike" onClick={toggle}>Stop</button></span>}
      {hint && !listening && <span className="mic-hint" role="status">{hint}</span>}
    </span>
  )
}
