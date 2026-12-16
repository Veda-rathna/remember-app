import { describe, expect, it } from 'vitest'
import { parseEntry } from './quick.js'
import { addStep, moveStep, stepProgress, toggleStep } from './steps.js'
import { emptyState } from './store.js'
import type { Task } from './types.js'

const task = (o: Partial<Task> = {}): Task => ({ id: 't', title: 'T', priority: 'medium', status: 'active', dueDate: '2026-12-14', reminders: [], history: [], createdAt: '2026-12-01', ...o })
const three = () => ['a', 'b', 'c'].reduce((t, n) => addStep(t, n), task())

describe('steps', () => {
  it('adds steps and ignores blanks', () => {
    const t = three()
    expect(t.steps!.map((s) => s.title)).toEqual(['a', 'b', 'c'])
    expect(addStep(t, '  ')).toBe(t)
  })
  it('toggles and counts progress', () => {
    const t = three()
    const n = toggleStep(t, t.steps![1].id)
    expect(stepProgress(n)).toEqual({ done: 1, total: 3 })
    expect(stepProgress(toggleStep(n, t.steps![1].id))).toEqual({ done: 0, total: 3 })
    expect(stepProgress(task())).toEqual({ done: 0, total: 0 })
  })
  it('moves steps and stops at the ends', () => {
    const t = three()
    const [a, , c] = t.steps!
    expect(moveStep(t, a.id, 1).steps!.map((s) => s.title)).toEqual(['b', 'a', 'c'])
    expect(moveStep(t, c.id, -1).steps!.map((s) => s.title)).toEqual(['a', 'c', 'b'])
    expect(moveStep(t, a.id, -1)).toBe(t)
    expect(moveStep(t, c.id, 1)).toBe(t)
  })
  it('completes the task when all steps are ticked and doneWithSteps is on', () => {
    let t: Task = { ...three(), doneWithSteps: true }
    for (const s of t.steps!) t = toggleStep(t, s.id, '2026-12-14')
    expect(t.status).toBe('done')
    expect(t.history).toHaveLength(1)
  })
  it('does not auto-complete without the flag', () => {
    let t = three()
    for (const s of t.steps!) t = toggleStep(t, s.id)
    expect(t.status).toBe('active')
  })
  it('unticks steps when a repeating task is completed', () => {
    let t: Task = { ...three(), doneWithSteps: true, recurrence: { every: 1, unit: 'week', anchor: 'schedule' } }
    for (const s of t.steps!) t = toggleStep(t, s.id, '2026-12-14')
    expect(t.status).toBe('active')
    expect(t.dueDate).toBe('2026-12-21')
    expect(stepProgress(t)).toEqual({ done: 0, total: 3 })
  })
})

describe('quick add steps', () => {
  const p = (s: string) => parseEntry(s, '2026-12-14', emptyState())
  it('reads "Title: a, b, c"', () => {
    expect(p('Pack for trip: passport, charger, tickets')).toMatchObject({ kind: 'task', title: 'Pack for trip', steps: ['passport', 'charger', 'tickets'] })
  })
  it('needs two or more items', () => {
    expect((p('Note: milk') as { steps?: string[] }).steps).toBeUndefined()
  })
})
