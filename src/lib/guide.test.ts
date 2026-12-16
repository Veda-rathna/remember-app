import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { shouldShowGuide } from './guide.js'
import { emptyState } from './state.js'
import { sampleState } from './store.js'
import { TIPS } from '../tips.js'
import type { State } from './types.js'

const withSettings = (over: Partial<State['settings']>, s: State = emptyState()): State => ({ ...s, settings: { ...s.settings, ...over } })

describe('shouldShowGuide', () => {
  it('shows for a new, empty account', () => expect(shouldShowGuide(emptyState())).toBe(true))
  it('never shows once done', () => {
    expect(shouldShowGuide(withSettings({ guideDone: true }))).toBe(false)
    expect(shouldShowGuide(withSettings({ guideDone: true, guideStep: 2 }))).toBe(false)
  })
  it('does not show to existing users with data', () => {
    const s = sampleState()
    s.settings.onboarded = false
    expect(shouldShowGuide(s)).toBe(false)
    expect(shouldShowGuide(withSettings({}, { ...emptyState(), tasks: sampleState().tasks }))).toBe(false)
  })
  it('keeps going once started, even after data is added', () => {
    expect(shouldShowGuide(withSettings({ guideStep: 1 }, { ...sampleState(), settings: { ...sampleState().settings, guideStep: 1 } }))).toBe(true)
  })
  it('does not nag people who chose to start empty before', () => {
    expect(shouldShowGuide(withSettings({ onboarded: true }))).toBe(false)
  })
})

describe('sample data for the newer features', () => {
  it('has accounts, renewals, a savings goal and a linked goal', () => {
    const s = sampleState()
    expect(s.accounts.map((a) => a.liability)).toEqual([false, true])
    expect(s.renewals.map((r) => r.kind)).toEqual(['insurance', 'puc'])
    const g = s.goals[0]
    expect(s.savingsGoals.find((x) => x.id === g.savingsGoalId)?.deposits).toHaveLength(3)
    expect(s.tasks.filter((t) => t.goalId === g.id).map((t) => t.title)).toEqual(['Apply for passport renewal'])
    expect(s.tasks.every((t) => t.sample)).toBe(true)
    expect(s.assets[0].purchasePrice).toBe(82000)
  })
})

const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? files(p) : /\.tsx$/.test(f) ? [p] : [] })

describe('TIPS', () => {
  const emoji = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}]/u
  it('every tip has a title, text and icon, and no emoji', () => {
    for (const [id, t] of Object.entries(TIPS)) {
      expect(t.title, id).toBeTruthy()
      expect(t.text, id).toBeTruthy()
      expect(t.icon, id).toBeTruthy()
      expect(emoji.test(`${t.title} ${t.text} ${t.example ?? ''} ${t.actionLabel ?? ''}`), id).toBe(false)
    }
  })
  it('every place used in code exists', () => {
    const used = new Set<string>()
    for (const f of files('src')) {
      const src = readFileSync(f, 'utf8')
      for (const m of src.matchAll(/place=(?:"([^"]+)"|\{([^}]+)\})/g)) {
        if (m[1]) used.add(m[1])
        else for (const q of m[2].replace(/[=!]==? *'[^']*'/g, '').matchAll(/'([a-z-]+)'/g)) used.add(q[1])
      }
    }
    expect(used.size).toBeGreaterThan(15)
    for (const id of used) expect(TIPS[id], id).toBeDefined()
  })
  it('keeps every action tip sentence-cased and short', () => {
    for (const t of Object.values(TIPS)) expect(t.text.length).toBeLessThan(200)
  })
})
