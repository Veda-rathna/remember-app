import { describe, expect, it } from 'vitest'
import { stuckTasks } from './stuck.js'
import { emptyState } from './store.js'
import type { Task } from './types.js'

const REF = '2026-12-16'
let n = 0
const task = (p: Partial<Task>): Task => ({ id: 's' + n++, title: 'x', priority: 'medium', status: 'active', reminders: [], history: [], createdAt: '2026-12-10', ...p })
const run = (...t: Task[]) => { const st = emptyState(); st.tasks = t; return stuckTasks(st, REF) }
const push = (k: number) => Array.from({ length: k }, () => ({ from: '2026-12-01', to: '2026-12-02', at: '2026-12-01T10:00:00Z' }))

describe('stuckTasks', () => {
  it('flags pushed 3+ times', () => {
    const r = run(task({ pushes: push(4), dueDate: '2026-12-20' }), task({ pushes: push(2) }))
    expect(r).toHaveLength(1)
    expect(r[0].why).toBe('pushed'); expect(r[0].label).toBe('Pushed 4 times')
  })
  it('flags overdue more than 14 days', () => {
    expect(run(task({ dueDate: '2026-11-26' }))[0].label).toBe('Overdue 20 days')
    expect(run(task({ dueDate: '2026-12-02' }))).toHaveLength(0)
  })
  it('flags untouched tasks', () => {
    const r = run(task({ createdAt: '2026-11-01' }))
    expect(r[0].why).toBe('untouched'); expect(r[0].label).toBe('Not touched in 45 days')
    expect(run(task({ createdAt: '2026-11-01', dueDate: '2026-12-30' }))).toHaveLength(0)
    expect(run(task({ createdAt: '2026-11-01', pushes: [{ to: 'a', at: '2026-12-10T00:00:00Z' }] }))).toHaveLength(0)
    expect(run(task({ createdAt: '2026-12-01' }))).toHaveLength(0)
  })
  it('priority pushed over overdue, one entry per task', () => {
    const r = run(task({ pushes: push(3), dueDate: '2026-11-01', createdAt: '2026-10-01' }))
    expect(r).toHaveLength(1); expect(r[0].why).toBe('pushed')
  })
  it('skips someday, inbox, recurring, done, and kept tasks', () => {
    const o = { dueDate: '2026-11-01' }
    expect(run(task({ ...o, someday: true }), task({ ...o, inbox: true }), task({ ...o, status: 'done' }),
      task({ ...o, recurrence: { type: 'daily' } as never }), task({ ...o, stuckOkUntil: '2026-12-20' }))).toHaveLength(0)
    expect(run(task({ ...o, stuckOkUntil: '2026-12-10' }))).toHaveLength(1)
  })
  it('waiting tasks only after follow-up is 14+ days late', () => {
    expect(run(task({ waiting: { who: 'a', since: '2026-10-01', followUp: '2026-11-25' }, dueDate: '2026-10-01' }))[0].label).toBe('Waiting 3 weeks')
    expect(run(task({ waiting: { who: 'a', since: '2026-10-01', followUp: '2026-12-10' } }))).toHaveLength(0)
    expect(run(task({ waiting: { who: 'a', since: '2026-10-01' }, dueDate: '2026-10-01' }))).toHaveLength(0)
  })
  it('sorts worst first and caps at 10', () => {
    const many = Array.from({ length: 12 }, (_, i) => task({ dueDate: `2026-11-${String(i + 1).padStart(2, '0')}` }))
    const r = run(...many, task({ pushes: push(3) }))
    expect(r).toHaveLength(10); expect(r[0].why).toBe('pushed'); expect(r[1].label).toBe('Overdue 45 days')
  })
})
