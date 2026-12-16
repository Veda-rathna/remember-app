import { describe, expect, it } from 'vitest'
import { bringBack, doneSorting, inboxCount, isUndatedCapture, listFor, setArea, sortToDate, sortToSomeday, waitingLine } from './inbox.js'
import type { Task } from './types.js'

const task = (p: Partial<Task>): Task => ({ id: Math.random().toString(36), title: 'T', priority: 'medium', status: 'active', reminders: [0], history: [], createdAt: '2026-01-01', ...p })

describe('inbox lists', () => {
  const a = task({ inbox: true }), b = task({ dueDate: '2026-12-20' }), c = task({ waiting: { who: 'Ravi', since: '2026-12-01' } })
  const d = task({ someday: true }), e = task({ status: 'done' }), f = task({ status: 'archived', inbox: true })
  const all = [a, b, c, d, e, f]
  it('splits tasks into tabs', () => {
    expect(listFor('inbox', all)).toEqual([a])
    expect(listFor('active', all)).toEqual([b])
    expect(listFor('waiting', all)).toEqual([c])
    expect(listFor('someday', all)).toEqual([d])
    expect(listFor('done', all)).toEqual([e])
    expect(listFor('archived', all)).toEqual([f])
    expect(listFor('plans', all)).toEqual([])
    expect(inboxCount(all)).toBe(1)
  })
})

describe('sorting', () => {
  it('a date clears inbox', () => {
    const t = sortToDate(task({ inbox: true }), '2026-12-20')
    expect(t.inbox).toBeUndefined(); expect(t.dueDate).toBe('2026-12-20')
  })
  it('an area keeps it in the inbox', () => {
    const t = setArea(task({ inbox: true }), 'home')
    expect(t.inbox).toBe(true); expect(t.areaId).toBe('home')
  })
  it('someday, done sorting and bring back', () => {
    const s = sortToSomeday(task({ inbox: true }))
    expect(s.inbox).toBeUndefined(); expect(s.someday).toBe(true)
    expect(bringBack(s).someday).toBeUndefined()
    expect(doneSorting(task({ inbox: true })).inbox).toBeUndefined()
  })
  it('capture rule', () => {
    expect(isUndatedCapture({})).toBe(true)
    expect(isUndatedCapture({ dueDate: '2026-12-20' })).toBe(false)
    expect(isUndatedCapture({ recurrence: { every: 1, unit: 'day' } })).toBe(false)
  })
  it('waiting line', () => {
    const f = (d: string) => d.slice(5)
    expect(waitingLine({ who: 'Ravi', since: '2026-12-01', followUp: '2026-12-10' }, f)).toBe('Waiting for Ravi since 12-01, follow up 12-10')
    expect(waitingLine({ who: 'Ravi', since: '2026-12-01' }, f)).toBe('Waiting for Ravi since 12-01')
  })
})
