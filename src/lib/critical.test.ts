import { describe, expect, it } from 'vitest'
import { criticalTasks, scoreTask } from './critical.js'
import { autoSchedule } from './autoschedule.js'
import { emptyState } from './store.js'
import type { Task } from './types.js'

const REF = '2026-12-14'
const task = (p: Partial<Task>): Task => ({ id: Math.random().toString(36), title: 'T', priority: 'low', status: 'active', reminders: [0], history: [], createdAt: '2026-01-01', ...p })
const push = (n: number) => Array.from({ length: n }, () => ({ from: '2026-12-10', to: '2026-12-12', at: '2026-12-10T00:00:00Z', how: 'edit' as const }))

describe('scoreTask', () => {
  it('scores priority', () => {
    const st = { ...emptyState(), tasks: [] as Task[] }
    for (const [p, n] of [['urgent', 40], ['high', 25], ['medium', 10], ['low', 0]] as const) expect(scoreTask(task({ priority: p }), st, REF).score).toBe(n)
  })
  it('scores dates, deadline above due date', () => {
    const st = emptyState()
    const s = (p: Partial<Task>) => scoreTask(task(p), st, REF)
    expect(s({ dueDate: '2026-12-10' }).score).toBeGreaterThan(s({ dueDate: REF }).score)
    expect(s({ deadline: REF }).score).toBeGreaterThan(s({ dueDate: REF }).score)
    expect(s({ deadline: '2026-12-16' }).reasons[0]).toBe('Deadline in 2 days')
    expect(s({ deadline: '2026-12-20' }).score).toBe(8)
    expect(s({ deadline: '2026-12-30' }).score).toBe(0)
    expect(s({ deadline: '2026-12-10' }).score).toBe(30)
  })
  it('counts pushes with a cap', () => {
    const st = emptyState()
    expect(scoreTask(task({ pushes: push(3) }), st, REF)).toEqual({ score: 18, reasons: ['Pushed 3 times'] })
    expect(scoreTask(task({ pushes: push(9) }), st, REF).score).toBe(24)
  })
  it('counts tasks waiting on it, only active ones', () => {
    const a = task({ id: 'a' })
    const st = { ...emptyState(), tasks: [a, task({ blockedBy: ['a'] }), task({ blockedBy: ['a'] }), task({ blockedBy: ['a'], status: 'done' })] }
    expect(scoreTask(a, st, REF)).toEqual({ score: 20, reasons: ['2 tasks wait on this'] })
  })
  it('adds a near goal date', () => {
    const st = { ...emptyState(), goals: [{ id: 'g', name: 'G', color: '#000', targetDate: '2027-01-05', createdAt: REF }] }
    expect(scoreTask(task({ goalId: 'g' }), st, REF).score).toBe(10)
    st.goals[0].targetDate = '2027-03-01'
    expect(scoreTask(task({ goalId: 'g' }), st, REF).score).toBe(0)
  })
  it('scores parked and inactive tasks 0', () => {
    const st = emptyState()
    expect(scoreTask(task({ priority: 'urgent', someday: true }), st, REF).score).toBe(0)
    expect(scoreTask(task({ priority: 'urgent', inbox: true }), st, REF).score).toBe(0)
    expect(scoreTask(task({ priority: 'urgent', status: 'done' }), st, REF).score).toBe(0)
  })
})

describe('criticalTasks', () => {
  it('returns the top n with score 30 or more, sorted', () => {
    const st = { ...emptyState(), tasks: [
      task({ id: 'a', priority: 'urgent', dueDate: REF }), task({ id: 'b', priority: 'urgent' }), task({ id: 'c', priority: 'high' }),
      task({ id: 'd', priority: 'urgent', deadline: '2026-12-01' }), task({ id: 'e', priority: 'urgent', dueDate: '2026-12-15' }),
    ] }
    expect(criticalTasks(st, REF).map((x) => x.task.id)).toEqual(['d', 'a', 'e'])
    expect(criticalTasks(st, REF, 10).map((x) => x.task.id)).toEqual(['d', 'a', 'e', 'b'])
  })
})

describe('auto-plan order', () => {
  it('uses the score before priority', () => {
    const st = { ...emptyState(), tasks: [task({ id: 'hi', title: 'A', priority: 'high' }), task({ id: 'ov', title: 'B', priority: 'medium', deadline: '2026-12-10', pushes: push(3) })] }
    const r = autoSchedule(st, { from: REF, days: 1, workStart: '09:00', workEnd: '12:00', gapMin: 0, nowMin: 0 })
    expect(r.placed.map((p) => p.taskId)).toEqual(['ov', 'hi'])
  })
})
