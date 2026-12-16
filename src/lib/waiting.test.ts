import { describe, expect, it } from 'vitest'
import { allItems, generateNotifications } from './engine.js'
import { emptyState } from './store.js'
import { defaultFollowUp, startWaiting, waitingItems } from './waiting.js'
import type { Task } from './types.js'

const task = (p: Partial<Task>): Task => ({ id: Math.random().toString(36), title: 'Quote', priority: 'medium', status: 'active', reminders: [0], history: [], createdAt: '2026-01-01', ...p })
const REF = '2026-12-16'
const stWith = (...tasks: Task[]) => ({ ...emptyState(), tasks })

describe('waiting follow-ups', () => {
  it('defaults follow-up to 3 days and starts today', () => {
    expect(defaultFollowUp(REF)).toBe('2026-12-19')
    expect(startWaiting(' Sam ', '2026-12-19', REF)).toEqual({ who: 'Sam', since: REF, followUp: '2026-12-19' })
  })
  it('lists follow-ups within 7 days with the right status', () => {
    const st = stWith(
      task({ id: 'a', waiting: { who: 'Sam', since: '2026-12-10', followUp: '2026-12-14' } }),
      task({ id: 'b', waiting: { who: 'Ann', since: '2026-12-10', followUp: REF } }),
      task({ id: 'c', waiting: { who: 'Bo', since: '2026-12-10', followUp: '2026-12-20' } }),
      task({ id: 'd', waiting: { who: 'Cy', since: '2026-12-10', followUp: '2026-12-30' } }),
      task({ id: 'e', waiting: { who: 'Di', since: '2026-12-10' } }),
      task({ id: 'f', status: 'done', waiting: { who: 'Ed', since: '2026-12-10', followUp: REF } }),
    )
    const items = waitingItems(st, REF)
    expect(items.map((i) => [i.id, i.status])).toEqual([['a', 'overdue'], ['b', 'due'], ['c', 'soon']])
    expect(items[0]).toMatchObject({ key: 'waiting:a', kind: 'task', title: 'Follow up: Quote', date: '2026-12-14' })
    expect(items[0].detail).toMatch(/^Waiting for Sam since /)
  })
  it('shows in allItems and notifies once, without normal task alerts', () => {
    const st = stWith(task({ id: 'a', dueDate: '2026-12-01', waiting: { who: 'Sam', since: '2026-12-10', followUp: REF } }))
    expect(allItems(st, REF).filter((i) => i.key === 'waiting:a')).toHaveLength(1)
    expect(allItems(st, REF).some((i) => i.key === 'task:a')).toBe(false)
    const n = generateNotifications(st, REF)
    expect(n).toHaveLength(1)
    expect(n[0]).toMatchObject({ title: 'Follow up: Quote', ref: { kind: 'task', id: 'a' } })
    expect(generateNotifications({ ...st, notifications: n }, REF)).toHaveLength(0)
  })
})
