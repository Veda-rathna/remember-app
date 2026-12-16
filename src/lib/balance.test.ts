import { describe, expect, it } from 'vitest'
import { areaBalance, nudgeArea, scoreOf } from './balance.js'
import { briefText, dailyBrief } from './brief.js'
import { emptyState } from './store.js'
import type { Habit, Task } from './types.js'

const REF = '2026-12-16'
let n = 0
const task = (p: Partial<Task>): Task => ({ id: 'bl' + n++, title: 'x', priority: 'medium', status: 'active', reminders: [], history: [], createdAt: '2026-11-01', ...p })
const st0 = () => {
  const st = emptyState()
  st.lifeAreas = [{ id: 'health', name: 'Health', color: '#f00' }, { id: 'home', name: 'Home', color: '#0f0' }]
  return st
}
const done = (dueDate: string, doneDate: string) => ({ id: 'c' + n++, dueDate, doneDate })

describe('area balance', () => {
  it('is null with nothing planned', () => {
    const b = areaBalance(st0(), REF)
    expect(b.map((x) => x.score)).toEqual([null, null])
    expect(b[0].neglected).toBe(false)
  })
  it('weights tasks 0.5, habits 0.25, goals 0.25 and renormalises', () => {
    expect(scoreOf({ tasks: { due: 2, onTime: 2 }, habits: { planned: 4, done: 0 }, goals: { avgPct: 0, count: 0 } })).toBe(67)
    expect(scoreOf({ tasks: { due: 1, onTime: 1 }, habits: { planned: 1, done: 0 }, goals: { avgPct: 1, count: 1 } })).toBe(75)
    expect(scoreOf({ tasks: { due: 0, onTime: 0 }, habits: { planned: 0, done: 0 }, goals: { avgPct: 0.4, count: 1 } })).toBe(40)
  })
  it('counts on-time completions and overdue open tasks', () => {
    const st = st0()
    st.tasks = [
      task({ areaId: 'health', status: 'done', dueDate: '2026-12-10', history: [done('2026-12-10', '2026-12-10')] }),
      task({ areaId: 'health', status: 'done', dueDate: '2026-12-05', history: [done('2026-12-05', '2026-12-08')] }),
      task({ areaId: 'health', dueDate: '2026-12-01' }),
    ]
    const h = areaBalance(st, REF)[0]
    expect(h.parts.tasks).toEqual({ due: 3, onTime: 1 })
    expect(h.score).toBe(33)
    expect(h.lastActivity).toBe('2026-12-10')
    expect(h.daysSince).toBe(6)
    expect(h.neglected).toBe(false)
  })
  it('flags neglect after 14 days or no activity with open items', () => {
    const st = st0()
    st.tasks = [task({ areaId: 'health', status: 'done', history: [done('2026-11-30', '2026-11-30')] }), task({ areaId: 'home', dueDate: '2027-01-01' })]
    const b = areaBalance(st, REF)
    expect(b[0].daysSince).toBe(16)
    expect(b[0].neglected).toBe(true)
    expect(b[1].daysSince).toBeUndefined()
    expect(b[1].neglected).toBe(true)
  })
  it('uses habit check-ins as activity', () => {
    const st = st0()
    const h: Habit = { id: 'h1', name: 'Run', color: '#fff', target: 1, log: { '2026-12-15': 1 }, createdAt: '2026-12-01', areaId: 'health' }
    st.habits = [h]
    const b = areaBalance(st, REF)[0]
    expect(b.daysSince).toBe(1)
    expect(b.parts.habits.done).toBe(1)
  })
})

describe('nudge', () => {
  const stale = () => {
    const st = st0()
    st.tasks = [task({ areaId: 'health', status: 'done', history: [done('2026-11-30', '2026-11-30')] }), task({ areaId: 'health', dueDate: '2027-01-01' }), task({ areaId: 'home', status: 'done', history: [done('2026-12-01', '2026-12-01')] }), task({ areaId: 'home', dueDate: '2027-01-01' })]
    return st
  }
  it('picks the most neglected area with open items', () => {
    expect(nudgeArea(stale(), REF)).toEqual({ areaId: 'health', name: 'Health', days: 16 })
  })
  it('skips areas without open items and respects the setting', () => {
    const st = stale()
    st.tasks = st.tasks.filter((t) => !(t.areaId === 'health' && t.status === 'active'))
    expect(nudgeArea(st, REF)?.areaId).toBe('home')
    const st2 = stale()
    st2.settings.areaNudge = false
    expect(nudgeArea(st2, REF)).toBeUndefined()
  })
  it('adds a line to the morning summary', () => {
    const b = dailyBrief(stale(), REF)
    expect(b.nudge?.areaId).toBe('health')
    expect(briefText(b, 'morning')!.body).toContain('Health: nothing done in 16 days. Add one small step?')
  })
})
