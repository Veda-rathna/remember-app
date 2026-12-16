import { describe, expect, it } from 'vitest'
import { emptyState } from './store.js'
import { workload } from './workload.js'
import type { Task } from './types.js'

const REF = '2026-12-14' // Monday
const task = (p: Partial<Task>): Task => ({ id: 't' + Math.random(), title: 'x', priority: 'medium', status: 'active', reminders: [], history: [], createdAt: REF, ...p })

describe('workload', () => {
  it('counts free working minutes and skips non-working days', () => {
    const st = emptyState()
    st.settings.workStart = '09:00'; st.settings.workEnd = '17:00'; st.settings.workDays = [1, 2, 3, 4, 5]
    const w = workload(st, REF, 7)
    expect(w.perDay.map((d) => d.freeMin)).toEqual([480, 480, 480, 480, 480, 0, 0])
    expect(w.plannedMin).toBe(0)
    expect(w.overBy).toBe(0)
  })
  it('starts today from now and subtracts timed blocks', () => {
    const st = emptyState()
    st.settings.workStart = '09:00'; st.settings.workEnd = '17:00'
    st.tasks = [task({ dueDate: REF, dueTime: '10:00', durationMin: 60 }), task({ dueDate: REF, dueTime: '15:00', durationMin: 120 })]
    const w = workload(st, REF, 1, 14 * 60)
    expect(w.freeMin).toBe(60)
    expect(w.plannedMin).toBe(180)
    expect(w.overBy).toBe(120)
  })
  it('adds untimed tasks, overdue ones today, default duration, and skips parked', () => {
    const st = emptyState()
    st.settings.defaultDurationMin = 45
    st.tasks = [
      task({ dueDate: '2026-12-10', durationMin: 30 }), task({ dueDate: '2026-12-16' }), task({ dueDate: '2026-12-30' }),
      task({ dueDate: REF, someday: true }), task({ dueDate: REF, status: 'done' }),
    ]
    const w = workload(st, REF, 7)
    expect(w.plannedMin).toBe(75)
    expect(w.perDay[0].plannedMin).toBe(30)
    expect(w.perDay[2].plannedMin).toBe(45)
  })
  it('counts timed habits and recurring blocks', () => {
    const st = emptyState()
    st.tasks = [task({ dueDate: REF, dueTime: '07:00', durationMin: 30, recurrence: { every: 1, unit: 'day', anchor: 'schedule' } })]
    expect(workload(st, REF, 7).plannedMin).toBe(210)
  })
  it('scales untimed tasks by the pad factor', () => {
    const st = emptyState()
    st.settings.estimatePad = true
    st.tasks = [task({ dueDate: REF, durationMin: 60 })]
    for (let i = 0; i < 5; i++) st.tasks.push(task({ status: 'done', history: [{ id: 'h' + i, dueDate: REF, doneDate: REF, estimateMin: 30, actualMin: 60 }] }))
    expect(workload(st, REF, 1).plannedMin).toBe(120)
  })
})
