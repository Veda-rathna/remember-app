import { describe, expect, it } from 'vitest'
import { areaSummary } from './areaView.js'
import type { State } from './types.js'

const task = (p: object) => ({ id: Math.random().toString(36), title: 'T', priority: 'medium', status: 'active', reminders: [0], history: [], createdAt: '2026-01-01', ...p })
const mk = (p: object) => ({ tasks: [], habits: [], goals: [], focusSessions: [], ...p }) as unknown as State
const ref = '2026-12-16'

describe('areaSummary', () => {
  it('filters by area and sorts open tasks by due date', () => {
    const st = mk({
      tasks: [task({ title: 'b', areaId: 'home', dueDate: '2026-12-20' }), task({ title: 'a', areaId: 'home', dueDate: '2026-12-18' }), task({ title: 'x', areaId: 'career' }), task({ title: 'd', areaId: 'home', status: 'done' }), task({ title: 'n', areaId: 'home' })],
      habits: [{ id: 'h', name: 'Run', areaId: 'home', log: {} }, { id: 'h2', name: 'Old', areaId: 'home', archived: true, log: {} }],
      goals: [{ id: 'g', name: 'G', areaId: 'home' }, { id: 'g2', name: 'Done', areaId: 'home', done: true }],
    })
    const s = areaSummary(st, 'home', ref)
    expect(s.openTasks.map((t) => t.title)).toEqual(['a', 'b', 'n'])
    expect(s.habits.map((h) => h.name)).toEqual(['Run'])
    expect(s.goals.map((g) => g.name)).toEqual(['G'])
  })
  it('finds last done, ignores skipped, counts 30 days and focus', () => {
    const st = mk({
      tasks: [task({ title: 'Fix tap', areaId: 'home', history: [{ id: '1', dueDate: '', doneDate: '2026-12-10' }, { id: '2', dueDate: '', doneDate: '2026-12-15', skipped: true }, { id: '3', dueDate: '', doneDate: '2026-10-01' }] })],
      habits: [{ id: 'h', name: 'Run', areaId: 'home', log: { '2026-12-12': 1, '2026-12-13': 0 } }],
      focusSessions: [{ id: 'f', title: 'x', areaId: 'home', start: '2026-12-14T09:00:00', minutes: 90, completed: true }, { id: 'g', title: 'y', areaId: 'home', start: '2026-09-14T09:00:00', minutes: 50, completed: true }, { id: 'o', title: 'z', areaId: 'career', start: '2026-12-14T09:00:00', minutes: 20, completed: true }],
    })
    const s = areaSummary(st, 'home', ref)
    expect(s.lastDone).toEqual({ title: 'Run', date: '2026-12-12' })
    expect(s.doneLast30).toBe(2)
    expect(s.focusMinLast30).toBe(90)
  })
  it('is empty for an unused area', () => {
    const s = areaSummary(mk({}), 'x', ref)
    expect(s.lastDone).toBeUndefined(); expect(s.doneLast30).toBe(0); expect(s.openTasks).toEqual([])
  })
})
