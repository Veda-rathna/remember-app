import { describe, expect, it } from 'vitest'
import { checkStop, errorKind, heard, joinTranscript, MAX_MS, SILENCE_MS, START_MS, startClock } from './voice.js'

describe('voice timing', () => {
  it('keeps listening while words keep coming', () => {
    let c = startClock(0)
    c = heard(c, 1000, 'pay')
    expect(checkStop(c, 2900)).toBeNull()
    c = heard(c, 2900, 'pay rent')
    expect(checkStop(c, 4800)).toBeNull()
  })
  it('stops after 2 seconds of silence once words were heard', () => {
    const c = heard(startClock(0), 1000, 'pay rent')
    expect(checkStop(c, 1000 + SILENCE_MS - 1)).toBeNull()
    expect(checkStop(c, 1000 + SILENCE_MS)).toBe('silence')
  })
  it('gives longer to start speaking', () => {
    const c = startClock(0)
    expect(checkStop(c, SILENCE_MS + 500)).toBeNull()
    expect(checkStop(c, START_MS)).toBe('silence')
  })
  it('stops at 20 seconds even when still talking', () => {
    let c = startClock(0)
    for (let t = 1000; t < MAX_MS; t += 1000) c = heard(c, t, 'words')
    expect(checkStop(c, MAX_MS - 1)).toBeNull()
    expect(checkStop(heard(c, MAX_MS, 'more'), MAX_MS)).toBe('timeout')
  })
  it('blank results do not count as speech', () => {
    const c = heard(startClock(0), 1500, '   ')
    expect(c.heard).toBe(false)
    expect(c.lastHeard).toBe(0)
  })
})

describe('voice text and errors', () => {
  it('joins results into one line', () => {
    expect(joinTranscript([[{ transcript: 'pay rent' }], [{ transcript: ' 15k  ' }]])).toBe('pay rent 15k')
    expect(joinTranscript([])).toBe('')
  })
  it('sorts error codes', () => {
    expect(errorKind('not-allowed')).toBe('denied')
    expect(errorKind('no-speech')).toBe('quiet')
    expect(errorKind('aborted')).toBe('ignore')
    expect(errorKind('network')).toBe('other')
  })
})
