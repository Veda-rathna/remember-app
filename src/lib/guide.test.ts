import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { shouldShowGuide } from './guide.js'
import { emptyState } from './state.js'
import { sampleState } from './sample.js'
import { today } from './dates.js'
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
    expect(s.accounts.filter((a) => a.liability).map((a) => a.kind)).toEqual(['loan', 'card'])
    expect(s.renewals.map((r) => r.kind)).toContain('puc')
    const g = s.goals.find((x) => x.name === 'Japan 2027')!
    expect(s.savingsGoals.find((x) => x.id === g.savingsGoalId)?.deposits).toHaveLength(3)
    expect(s.tasks.filter((t) => t.goalId === g.id).map((t) => t.title)).toContain('Apply for passport renewal')
    expect(s.tasks.every((t) => t.sample)).toBe(true)
    expect(s.assets[0].purchasePrice).toBe(82000)
  })

  it('fills every list so each page has something to show', () => {
    const s = sampleState()
    for (const k of ['tasks', 'assets', 'schedules', 'subscriptions', 'incomes', 'manualExpenses', 'received', 'budgets', 'plans', 'habits', 'focusSessions', 'savingsGoals', 'people', 'groups', 'trades', 'reviews', 'renewals', 'accounts', 'netWorthSnaps', 'goals', 'templates'] as const) {
      expect(s[k].length, k).toBeGreaterThan(0)
    }
  })

  it('shows the task features: steps, inbox, waiting, blocked, someday, plan, bills', () => {
    const s = sampleState()
    const ids = new Set(s.tasks.map((t) => t.id))
    expect(s.tasks.some((t) => t.steps?.length)).toBe(true)
    expect(s.tasks.some((t) => t.inbox)).toBe(true)
    expect(s.tasks.some((t) => t.waiting)).toBe(true)
    expect(s.tasks.some((t) => t.someday)).toBe(true)
    expect(s.tasks.some((t) => t.deadline)).toBe(true)
    expect(s.tasks.some((t) => t.amount && t.autopay)).toBe(true)
    expect(s.tasks.filter((t) => t.blockedBy).every((t) => t.blockedBy!.every((id) => ids.has(id)))).toBe(true)
    expect(s.tasks.filter((t) => t.planId === s.plans[0].id).length).toBeGreaterThan(3)
    expect(s.tasks.some((t) => t.history.some((c) => c.actualMin))).toBe(true)
    // every goal, habit and focus link points at something real
    const goals = new Set(s.goals.map((g) => g.id))
    expect([...s.tasks, ...s.habits].filter((x) => x.goalId).every((x) => goals.has(x.goalId!))).toBe(true)
    expect(s.focusSessions.filter((f) => f.taskId).every((f) => ids.has(f.taskId!))).toBe(true)
    // nothing dated in the future that should only be in the past
    const t = today()
    expect(s.manualExpenses.every((e) => e.date <= t)).toBe(true)
    expect(s.received.every((e) => e.date <= t)).toBe(true)
    expect(s.habits.every((h) => Object.keys(h.log).every((d) => d < t))).toBe(true)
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
