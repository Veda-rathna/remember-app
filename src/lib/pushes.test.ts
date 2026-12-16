import { describe, expect, it } from 'vitest'
import { describePush, mostPushed, pushesIn, shouldOffer, withDragPush } from './pushes.js'
import { moveTask, pushCount, snoozeTask } from './taskflow.js'
import type { Task } from './types.js'

const task = (over: Partial<Task> = {}): Task => ({ id: 't', title: 'T', status: 'active', history: [], createdAt: '2026-12-01', ...over }) as Task
const push = (at: string) => ({ from: '2026-12-10', to: '2026-12-11', at, how: 'edit' as const })

describe('pushes', () => {
  it('moveTask counts only later dates', () => {
    const t = task({ dueDate: '2026-12-10' })
    expect(pushCount(moveTask(t, '2026-12-12', 'review'))).toBe(1)
    expect(pushCount(moveTask(t, '2026-12-08', 'review'))).toBe(0)
    expect(pushCount(moveTask(task(), '2026-12-08', 'review'))).toBe(0)
  })
  it('snoozeTask records a snooze push', () => {
    const o = snoozeTask(task({ dueDate: '2026-12-10' }), '2026-12-12', '2026-12-10T08:00:00Z')
    expect(o.pushes).toEqual([{ from: '2026-12-10', to: '2026-12-12', at: '2026-12-10T08:00:00Z', how: 'snooze' }])
  })
  it('pushesIn counts by day', () => {
    const ts = [task({ pushes: [push('2026-12-01T10:00:00Z'), push('2026-12-05T10:00:00Z')] }), task({ id: 'b', pushes: [push('2026-12-05T01:00:00Z')] })]
    expect(pushesIn(ts, '2026-12-05', '2026-12-05')).toBe(2)
    expect(pushesIn(ts, '2026-12-01', '2026-12-31')).toBe(3)
    expect(pushesIn(ts, '2027-01-01', '2027-01-31')).toBe(0)
  })
  it('mostPushed ranks and skips unpushed', () => {
    const a = task({ id: 'a', title: 'A', pushes: [push('2026-12-01')] })
    const b = task({ id: 'b', title: 'B', pushes: [push('2026-12-01'), push('2026-12-02')] })
    const c = task({ id: 'c', title: 'C' })
    expect(mostPushed([a, b, c], 5).map((x) => [x.task.id, x.count])).toEqual([['b', 2], ['a', 1]])
    expect(mostPushed([a, b], 1)).toHaveLength(1)
  })
  it('shouldOffer needs 3 pushes, newest today, once per day', () => {
    const now = new Date('2026-12-16T12:00:00Z')
    const two = task({ pushes: [push('2026-12-14T10:00:00Z'), push('2026-12-16T10:00:00Z')] })
    expect(shouldOffer(two, now)).toBe(false)
    const three = task({ pushes: [push('2026-12-12T10:00:00Z'), push('2026-12-14T10:00:00Z'), push('2026-12-16T10:00:00Z')] })
    expect(shouldOffer(three, now)).toBe(true)
    const four = task({ pushes: [...three.pushes!, push('2026-12-16T11:00:00Z')] })
    expect(shouldOffer(four, now)).toBe(false)
    expect(shouldOffer(three, new Date('2026-12-17T12:00:00Z'))).toBe(false)
    expect(shouldOffer({ ...three, status: 'done' }, now)).toBe(false)
  })
  it('describePush and withDragPush', () => {
    expect(describePush({ from: '2026-12-12', to: '2026-12-15', at: 'x', how: 'snooze' }, (s) => s)).toBe('Moved from 2026-12-12 to 2026-12-15, snooze')
    const before = task({ dueDate: '2026-12-10' })
    expect(withDragPush(before, { ...before, dueDate: '2026-12-12' }).pushes).toHaveLength(1)
    expect(withDragPush(before, { ...before, dueDate: '2026-12-09' }).pushes).toBeUndefined()
  })
})
