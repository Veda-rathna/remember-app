import { describe, expect, it } from 'vitest'
import { mergeStates } from './sync.js'
import { emptyState } from './store.js'
import type { State, Task } from './types.js'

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
})
