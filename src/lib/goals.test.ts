import { describe, expect, it } from 'vitest'
import { goalProgress } from './goals.js'
import { emptyState } from './store.js'
import type { Goal, Habit, SavingsGoal, Task } from './types.js'

const REF = '2026-12-14'
let n = 0
const task = (p: Partial<Task>): Task => ({ id: 't' + n++, title: 'x', priority: 'medium', status: 'active', reminders: [], history: [], createdAt: '2026-12-01', goalId: 'g', ...p })
const habit = (p: Partial<Habit>): Habit => ({ id: 'h' + n++, name: 'Run', color: '#0ff', target: 1, log: {}, createdAt: '2026-01-01', goalId: 'g', ...p })
const goal: Goal = { id: 'g', name: 'Japan 2027', color: '#8c9bff', createdAt: '2026-01-01' }
const sav: SavingsGoal = { id: 's', name: 'Japan', target: 100000, color: '#fff', createdAt: '2026-01-01', deposits: [{ id: 'a', date: '2026-10-01', amount: 30000 }, { id: 'b', date: '2026-11-01', amount: 10000 }] }
const base = () => { const st = emptyState(); st.goals = [goal]; return st }

describe('goalProgress', () => {
  it('money only', () => {
    const st = base(); st.savingsGoals = [sav]
    const p = goalProgress(st, { ...goal, savingsGoalId: 's', targetDate: '2027-06-14' }, REF)
    expect(p.money).toMatchObject({ saved: 40000, target: 100000, pct: 0.4 })
    expect(p.money!.perMonth).toBeCloseTo(60000 / 6, 0)
    expect(p.steps).toBeUndefined()
    expect(p.overall).toBeCloseTo(0.4)
    expect(p.daysLeft).toBe(182)
  })
  it('steps only', () => {
    const st = base(); st.tasks = [task({ status: 'done' }), task({}), task({ status: 'archived' })]
    const p = goalProgress(st, goal, REF)
    expect(p.steps).toMatchObject({ done: 1, total: 2, pct: 0.5 })
    expect(p.money).toBeUndefined()
    expect(p.overall).toBe(0.5)
  })
  it('averages all three parts', () => {
    const st = base(); st.savingsGoals = [sav]
    st.tasks = [task({ status: 'done' }), task({})]
    st.habits = [habit({ log: Object.fromEntries(Array.from({ length: 15 }, (_, i) => [`2026-12-${String(i + 1).padStart(2, '0')}`, 1])) })]
    const p = goalProgress(st, { ...goal, savingsGoalId: 's' }, REF)
    expect(p.habits!.planned).toBe(30)
    expect(p.habits!.done).toBe(14)
    expect(p.overall).toBeCloseTo((0.4 + 0.5 + 14 / 30) / 3)
  })
  it('counts a repeating task done only while it is not overdue', () => {
    const st = base()
    const rec = { every: 1, unit: 'month' as const, anchor: 'schedule' as const }
    const hist = [{ id: 'c', dueDate: '2026-11-20', doneDate: '2026-11-20' }]
    st.tasks = [
      task({ recurrence: rec, dueDate: '2026-12-20', history: hist }), // done, next one in the future
      task({ recurrence: rec, dueDate: '2026-12-01', history: hist }), // overdue
      task({ recurrence: rec, dueDate: '2026-12-20' }), // never completed
    ]
    expect(goalProgress(st, goal, REF).steps).toMatchObject({ done: 1, total: 3 })
  })
  it('orders next steps by due date, three at most', () => {
    const st = base()
    st.tasks = [task({ title: 'd', dueDate: '2026-12-30' }), task({ title: 'a', dueDate: '2026-12-16' }), task({ title: 'none' }), task({ title: 'b', dueDate: '2026-12-20' }), task({ title: 'done', status: 'done' })]
    expect(goalProgress(st, goal, REF).steps!.next.map((t) => t.title)).toEqual(['a', 'b', 'd'])
  })
  it('measures habits over the last 30 days only on planned days', () => {
    const st = base()
    st.habits = [habit({ days: [1], log: { '2026-12-14': 1, '2026-12-07': 1, '2026-10-01': 1 } })]
    const p = goalProgress(st, goal, REF).habits!
    expect(p.planned).toBe(5) // Mondays: Nov 16, 23, 30, Dec 7, 14
    expect(p.done).toBe(2)
    expect(p.pct).toBeCloseTo(0.4)
  })
})
