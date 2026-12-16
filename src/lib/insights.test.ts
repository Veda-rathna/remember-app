import { describe, expect, it } from 'vitest'
import { compare, insights, periodRange, prevRange } from './insights.js'
import { emptyState } from './store.js'
import type { Task } from './types.js'

const REF = '2026-12-16'
let n = 0
const task = (p: Partial<Task>): Task => ({ id: 'in' + n++, title: 'x', priority: 'medium', status: 'active', reminders: [], history: [], createdAt: '2026-11-01', ...p })
const c = (dueDate: string, doneDate: string, extra = {}) => ({ id: 'c' + n++, dueDate, doneDate, ...extra })
const st0 = () => {
  const st = emptyState()
  st.lifeAreas = [{ id: 'health', name: 'Health', color: '#f00' }, { id: 'home', name: 'Home', color: '#0f0' }]
  return st
}

describe('periodRange', () => {
  it('week is Monday to Sunday', () => {
    expect(periodRange('week', REF, 0)).toEqual({ from: '2026-12-14', to: '2026-12-20', label: '14 to 20 Dec' })
    expect(periodRange('week', REF, -1)).toMatchObject({ from: '2026-12-07', to: '2026-12-13', label: '7 to 13 Dec' })
  })
  it('week across a year boundary', () => {
    expect(periodRange('week', REF, 2)).toMatchObject({ from: '2026-12-28', to: '2027-01-03', label: '28 Dec 2026 to 3 Jan 2027' })
  })
  it('month and year, with offsets over the year boundary', () => {
    expect(periodRange('month', REF, 0)).toEqual({ from: '2026-12-01', to: '2026-12-31', label: 'December 2026' })
    expect(periodRange('month', REF, 1)).toEqual({ from: '2027-01-01', to: '2027-01-31', label: 'January 2027' })
    expect(periodRange('month', '2026-01-10', -1)).toMatchObject({ from: '2025-12-01', to: '2025-12-31' })
    expect(periodRange('year', REF, -1)).toEqual({ from: '2025-01-01', to: '2025-12-31', label: '2025' })
    expect(prevRange('year', REF, 0).label).toBe('2025')
    expect(prevRange('month', REF, 0).label).toBe('November 2026')
  })
})

describe('insights', () => {
  it('counts done, on time, skipped, missed and postponed', () => {
    const st = st0()
    st.tasks = [
      task({ history: [c('2026-12-14', '2026-12-14'), c('2026-12-14', '2026-12-15'), c('2026-12-15', '2026-12-15', { skipped: true })] }),
      task({ dueDate: '2026-12-15', pushes: [{ to: '2026-12-15', at: '2026-12-14T10:00:00Z' }, { to: '2026-12-18', at: '2026-12-01T10:00:00Z' }] }),
    ]
    const r = insights(st, '2026-12-14', '2026-12-20', REF)
    expect(r.tasks).toEqual({ done: 2, onTime: 1, postponed: 1, missed: 1, skipped: 1 })
    expect(r.mostPostponed).toHaveLength(1)
    expect(r.mostPostponed[0].count).toBe(1)
  })
  it('adds focus minutes and timed tasks per area, sorted', () => {
    const st = st0()
    st.tasks = [task({ areaId: 'home', dueTime: '09:00', durationMin: 30, history: [c('2026-12-15', '2026-12-15')] }), task({ id: 'tt', areaId: 'health' })]
    st.focusSessions = [
      { id: 'f1', taskId: 'tt', title: 'a', start: '2026-12-15T12:00:00', minutes: 50, completed: true },
      { id: 'f2', title: 'b', start: '2026-12-15T12:00:00', minutes: 10, completed: true, areaId: 'home' },
      { id: 'f3', title: 'c', start: '2026-11-01T12:00:00', minutes: 99, completed: true },
    ]
    const r = insights(st, '2026-12-14', '2026-12-20', REF)
    expect(r.timeByArea.map((x) => [x.name, x.minutes])).toEqual([['Health', 50], ['Home', 40]])
    expect(r.focusMin).toBe(60)
  })
  it('measures routines against occurrences', () => {
    const st = st0()
    st.tasks = [task({ dueDate: '2026-12-16', recurrence: { every: 1, unit: 'day', anchor: 'schedule' }, history: [c('2026-12-14', '2026-12-14'), c('2026-12-15', '2026-12-15', { skipped: true })] })]
    const r = insights(st, '2026-12-14', '2026-12-20', REF)
    expect(r.routines).toEqual({ planned: 3, done: 1, rate: 1 / 3 })
  })
  it('counts goals reached, steps and the trend', () => {
    const st = st0()
    st.goals = [{ id: 'g', name: 'G', color: '#000', createdAt: '2026-01-01', done: true, doneAt: '2026-12-15' }, { id: 'h', name: 'H', color: '#000', createdAt: '2026-01-01', done: true, doneAt: '2026-11-15' }]
    st.tasks = [task({ goalId: 'g', history: [c('2026-12-15', '2026-12-15')] })]
    const r = insights(st, '2026-12-14', '2026-12-20', REF)
    expect(r.goals).toEqual({ reached: 1, stepsDone: 1 })
    expect(r.trend).toHaveLength(7)
    expect(r.trend[1].done).toBe(1)
    expect(r.timeByGoal).toEqual([])
    expect(insights(st, '2026-01-01', '2026-12-31', REF).trend).toHaveLength(12)
    expect(insights(st, '2026-12-01', '2026-12-31', REF).trend.length).toBeGreaterThanOrEqual(5)
  })
  it('lists the most postponed with counts in range only', () => {
    const st = st0()
    const p = (d: string) => ({ to: d, at: d + 'T08:00:00Z' })
    st.tasks = [task({ title: 'A', pushes: [p('2026-12-14'), p('2026-12-15'), p('2026-12-16')] }), task({ title: 'B', pushes: [p('2026-12-14'), p('2026-10-01')] })]
    const r = insights(st, '2026-12-14', '2026-12-20', REF)
    expect(r.mostPostponed.map((x) => [x.title, x.count])).toEqual([['A', 3], ['B', 1]])
  })
  it('compare gives deltas', () => {
    const st = st0()
    st.tasks = [task({ history: [c('2026-12-14', '2026-12-14'), c('2026-12-07', '2026-12-07'), c('2026-12-08', '2026-12-10')] })]
    const d = compare(insights(st, '2026-12-14', '2026-12-20', REF), insights(st, '2026-12-07', '2026-12-13', REF))
    expect(d.done).toBe(-1)
    expect(d.onTimePct).toBe(50)
  })
})
