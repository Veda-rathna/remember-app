// Voice entry timing as a small pure state machine: stop after a pause in speech, or after a hard limit.
export const SILENCE_MS = 2000
/** Before the first word the person gets longer to start talking. */
export const START_MS = 6000
export const MAX_MS = 20000

export interface VoiceClock { startedAt: number; lastHeard: number; heard: boolean }
export type StopReason = 'silence' | 'timeout' | null

export const startClock = (now: number): VoiceClock => ({ startedAt: now, lastHeard: now, heard: false })

/** Call whenever the recogniser returns words (interim or final). */
export const heard = (c: VoiceClock, now: number, text: string): VoiceClock =>
  text.trim() ? { ...c, lastHeard: now, heard: true } : c

/** Why listening should stop now, if it should. */
export function checkStop(c: VoiceClock, now: number): StopReason {
  if (now - c.startedAt >= MAX_MS) return 'timeout'
  if (now - c.lastHeard >= (c.heard ? SILENCE_MS : START_MS)) return 'silence'
  return null
}

/** All the pieces the recogniser has returned so far, as one line of text. */
export const joinTranscript = (parts: ArrayLike<ArrayLike<{ transcript: string }>>): string =>
  Array.from(parts, (r) => r[0]?.transcript ?? '').join(' ').replace(/\s+/g, ' ').trim()

/** What to tell the person for a recogniser error code. */
export function errorKind(code: string): 'denied' | 'quiet' | 'other' | 'ignore' {
  if (code === 'not-allowed' || code === 'service-not-allowed') return 'denied'
  if (code === 'no-speech') return 'quiet'
  if (code === 'aborted') return 'ignore'
  return 'other'
}
