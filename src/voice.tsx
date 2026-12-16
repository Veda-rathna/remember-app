// Voice entry: loaded only when the mic is first tapped. Turns speech into text with the browser's
// SpeechRecognition (Chrome sends the audio to Google's speech service; Safari and Firefox lack it).
import { ask } from './ui'
import { checkStop, errorKind, heard, joinTranscript, startClock, type StopReason } from './lib/voice'

interface Recognition {
  lang: string; continuous: boolean; interimResults: boolean
  start(): void; stop(): void; abort(): void
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
}
type Ctor = new () => Recognition
const ctor = (): Ctor | undefined => {
  const w = window as unknown as { SpeechRecognition?: Ctor; webkitSpeechRecognition?: Ctor }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition
}

export const supported = () => !!ctor()

const FLAG = 'remember.micExplained'

/** The first time ever, say what the microphone is used for. Resolves false when the person says not now. */
export async function explain(): Promise<boolean> {
  try { if (localStorage.getItem(FLAG)) return true } catch { /* ignore */ }
  const ok = await ask({
    title: 'Use the microphone?',
    body: <p>Your phone will ask to use the microphone. Remember turns your words into text; on Chrome the browser&apos;s speech service (Google) does this.</p>,
    ok: 'Continue', cancel: 'Not now',
  })
  if (ok) try { localStorage.setItem(FLAG, '1') } catch { /* ignore */ }
  return ok
}

export type Problem = 'denied' | 'quiet' | 'other'
export interface ListenOptions {
  lang: string
  /** the words so far (changes while the person speaks) */
  onText: (text: string) => void
  onEnd: (why: StopReason | 'stopped' | 'error') => void
  onProblem: (p: Problem) => void
}

/** Starts listening. Stops by itself after a 2 second pause or 20 seconds. */
export function listen(o: ListenOptions): { stop: () => void } {
  const R = ctor()!
  const rec = new R()
  rec.lang = o.lang
  rec.continuous = true
  rec.interimResults = true
  let clock = startClock(Date.now())
  let ended = false
  let why: StopReason | 'stopped' | 'error' = 'stopped'
  const finish = (w: typeof why) => { if (!ended) { why = w; try { rec.stop() } catch { /* ignore */ } } }
  rec.onresult = (e) => {
    const text = joinTranscript(e.results)
    clock = heard(clock, Date.now(), text)
    o.onText(text)
  }
  rec.onerror = (e) => {
    const k = errorKind(e.error)
    if (k === 'ignore') return
    why = 'error'
    o.onProblem(k)
  }
  const timer = setInterval(() => { const r = checkStop(clock, Date.now()); if (r) finish(r) }, 250)
  rec.onend = () => { ended = true; clearInterval(timer); o.onEnd(why) }
  try { rec.start() } catch { ended = true; clearInterval(timer); o.onProblem('other'); o.onEnd('error') }
  return { stop: () => finish('stopped') }
}
