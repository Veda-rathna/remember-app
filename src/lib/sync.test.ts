import { describe, expect, it } from 'vitest'
import { mergeStates } from './sync.js'
import { emptyState } from './store.js'
import type { Habit, SavingsGoal, State, Task } from './types.js'

const task = (id: string, title: string) => ({ id, title, categoryId: 'other', priority: 'low', status: 'active', reminders: [], history: [], createdAt: '2026-01-01' }) as unknown as Task
const withTasks = (...t: Task[]): State => ({ ...emptyState(), tasks: t })

describe('mergeStates (two devices editing at once)', () => {
  const base = withTasks(task('a', 'A'), task('b', 'B'), task('c', 'C'))

  it('keeps additions from both devices', () => {
    const local = withTasks(...base.tasks, task('l', 'phone'))
    const server = withTasks(...base.tasks, task('s', 'pc'))
    expect(mergeStates(base, local, server).tasks.map((t) => t.id)).toEqual(['a', 'b', 'c', 's', 'l'])
  })

  it('applies edits and deletes from both sides', () => {
    const local = withTasks(task('a', 'A edited on phone'), task('b', 'B'))           // deleted c
    const server = withTasks(task('a', 'A'), task('b', 'B edited on pc'), task('c', 'C'))
    const m = mergeStates(base, local, server)
    expect(m.tasks.map((t) => t.title)).toEqual(['A edited on phone', 'B edited on pc'])
  })

  it('does not lose an item the other device edited while this one deleted it', () => {
    const local = withTasks(task('a', 'A'), task('b', 'B'))
    const server = withTasks(task('a', 'A'), task('b', 'B'), task('c', 'C changed'))
    expect(mergeStates(base, local, server).tasks.map((t) => t.id)).toEqual(['a', 'b', 'c'])
  })

  it('merges settings field by field', () => {
    const local = { ...base, settings: { ...base.settings, currency: 'USD' } }
    const server = { ...base, settings: { ...base.settings, taskReminders: [1, 0] } }
    const m = mergeStates(base, local, server)
    expect(m.settings.currency).toBe('USD')
    expect(m.settings.taskReminders).toEqual([1, 0])
  })

  it('moves device-only data into a new account (empty base)', () => {
    const local = withTasks(task('x', 'old local'))
    expect(mergeStates(emptyState(), local, emptyState()).tasks.map((t) => t.id)).toEqual(['x'])
  })

  describe('two-level merge of the same item', () => {
    const goal = (deposits: { id: string; date: string; amount: number }[], extra: Partial<SavingsGoal> = {}) =>
      ({ id: 'g', name: 'Trip', target: 1000, color: '#fff', deposits, createdAt: '2026-01-01', ...extra }) as SavingsGoal
    const withGoals = (...g: SavingsGoal[]): State => ({ ...emptyState(), savingsGoals: g })
    const d = (id: string, amount = 10) => ({ id, date: '2026-02-01', amount })

    it('keeps deposits added to the same goal on two devices', () => {
      const base = withGoals(goal([d('d0')]))
      const local = withGoals(goal([d('d0'), d('dl')]))
      const server = withGoals(goal([d('d0'), d('ds')]))
      expect(mergeStates(base, local, server).savingsGoals[0].deposits.map((x) => x.id).sort()).toEqual(['d0', 'dl', 'ds'])
    })

    it('keeps existing behaviour when one side deletes and the other edits', () => {
      const base = withGoals(goal([]), )
      base.savingsGoals.push({ ...goal([]), id: 'h' })
      const local = withGoals(goal([]))                                   // deleted h
      const server = withGoals(goal([]), { ...goal([]), id: 'h', name: 'edited' })
      expect(mergeStates(base, local, server).savingsGoals.map((g) => g.id)).toEqual(['g', 'h'])
    })

    it('keeps habit log keys from both devices, taking the max when both changed one', () => {
      const habit = (log: Record<string, number>) => ({ id: 'h', name: 'Walk', color: '#fff', target: 2, log, createdAt: '2026-01-01' }) as Habit
      const mk = (log: Record<string, number>): State => ({ ...emptyState(), habits: [habit(log)] })
      const base = mk({ '2026-02-01': 1 })
      const local = mk({ '2026-02-01': 1, '2026-02-02': 1, '2026-02-03': 1 })
      const server = mk({ '2026-02-01': 1, '2026-02-03': 2, '2026-02-04': 1 })
      expect(mergeStates(base, local, server).habits[0].log).toEqual({ '2026-02-01': 1, '2026-02-02': 1, '2026-02-03': 2, '2026-02-04': 1 })
    })

    it('prefers the local change for plain fields', () => {
      const base = withGoals(goal([]))
      const local = withGoals(goal([d('dl')], { name: 'Phone name', target: 2000 }))
      const server = withGoals(goal([d('ds')], { name: 'PC name', color: '#000' }))
      const g = mergeStates(base, local, server).savingsGoals[0]
      expect(g.name).toBe('Phone name')
      expect(g.target).toBe(2000)
      expect(g.color).toBe('#000')
      expect(g.deposits).toHaveLength(2)
    })
  })
})
