import { describe, expect, it } from 'vitest'
import { addBlocker, blockerLine, dependents, dropBlocker, notifyDone, removeBlocker, unlockedBy, wouldCycle } from './blocking.js'
import type { Task } from './types.js'

const task = (id: string, o: Partial<Task> = {}): Task => ({ id, title: id.toUpperCase(), priority: 'medium', status: 'active', dueDate: '2026-12-14', reminders: [], history: [], createdAt: '2026-12-01', ...o })

describe('blocking', () => {
  it('detects self and indirect loops', () => {
    const all = [task('a', { blockedBy: ['b'] }), task('b', { blockedBy: ['c'] }), task('c')]
    expect(wouldCycle(all, 'a', 'a')).toBe(true)
    expect(wouldCycle(all, 'c', 'a')).toBe(true)
    expect(wouldCycle(all, 'a', 'c')).toBe(false)
  })
  it('adds and removes blockers', () => {
    const a = addBlocker(task('a'), 'b')
    expect(a.blockedBy).toEqual(['b'])
    expect(addBlocker(a, 'b')).toBe(a)
    expect(addBlocker(task('a'), 'a').blockedBy).toBeUndefined()
    expect(removeBlocker(a, 'b').blockedBy).toBeUndefined()
  })
  it('finds unlocked tasks', () => {
    const before = [task('a', { blockedBy: ['b', 'c'] }), task('b'), task('c')]
    const one = before.map((t) => (t.id === 'b' ? { ...t, status: 'done' as const } : t))
    expect(unlockedBy(before, one)).toEqual([])
    const both = one.map((t) => (t.id === 'c' ? { ...t, status: 'done' as const } : t))
    expect(unlockedBy(before, both).map((t) => t.id)).toEqual(['a'])
    expect(unlockedBy(both, both)).toEqual([])
  })
  it('lists dependents and drops deleted ids', () => {
    const all = [task('a', { blockedBy: ['b'] }), task('b'), task('c', { blockedBy: ['b'] })]
    expect(dependents(all, 'b').map((t) => t.id)).toEqual(['a', 'c'])
    dropBlocker(all, 'b')
    expect(all[0].blockedBy).toBeUndefined()
    expect(dependents(all, 'b')).toEqual([])
  })
  it('toasts on completion and builds the card line', () => {
    const before = [task('a', { blockedBy: ['b'] }), task('b')]
    expect(blockerLine(before[0], before)).toBe('Starts after: B')
    const msgs: string[] = []
    expect(notifyDone(before, 'b', (m) => msgs.push(m))).toBe(true)
    expect(msgs).toEqual(['Now you can start: A'])
    expect(notifyDone(before, 'a', (m) => msgs.push(m))).toBe(false)
  })
})
