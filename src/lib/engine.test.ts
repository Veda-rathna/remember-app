import { describe, expect, it } from 'vitest'
import { addInterval, addMonths } from './dates'
import { completeTask, maintInfo, renewSub, checkReading, generateNotifications } from './engine'
import { emptyState } from './store'
import type { Asset, Schedule, Subscription, Task } from './types'

const task = (p: Partial<Task>): Task => ({ id: 't', title: 'T', priority: 'medium', status: 'active', reminders: [0], history: [], createdAt: '2026-01-01', ...p })

describe('dates', () => {
  it('clamps month ends and keeps the anchor day', () => {
    expect(addMonths('2026-01-31', 1, 31)).toBe('2026-02-28')
    expect(addMonths('2026-02-28', 1, 31)).toBe('2026-03-31')
    expect(addInterval('2024-02-29', 1, 'year', 29)).toBe('2025-02-28')
  })
})

describe('tasks', () => {
  it('advances schedule-anchored recurrence and catches up missed occurrences', () => {
    const t = task({ dueDate: '2026-01-05', recurrence: { every: 1, unit: 'month', anchor: 'schedule', anchorDay: 5 } })
    const n = completeTask(t, '2026-04-10')
    expect(n.dueDate).toBe('2026-05-05')
    expect(n.history[0].missed).toBe(3)
  })
  it('completion anchor counts from done date', () => {
    const t = task({ dueDate: '2026-01-05', recurrence: { every: 3, unit: 'day', anchor: 'completion' } })
    expect(completeTask(t, '2026-01-07').dueDate).toBe('2026-01-10')
  })
  it('one-off task becomes done', () => {
    expect(completeTask(task({ dueDate: '2026-01-05' }), '2026-01-05').status).toBe('done')
  })
})

describe('maintenance', () => {
  const bike: Asset = { id: 'a', name: 'Bike', type: 'vehicle', meterUnit: 'km', createdAt: '', readings: [
    { id: '1', date: '2026-10-01', value: 12000 }, { id: '2', date: '2026-11-10', value: 13800 } ] }
  const s: Schedule = { id: 's', assetId: 'a', title: 'Oil', meterEvery: 3000, timeEvery: 6, timeUnit: 'month', baselineDate: '2026-10-01', baselineReading: 12000, reminderDays: 7, records: [] }
  it('estimates date from usage and takes whichever comes first', () => {
    const m = maintInfo(s, bike, '2026-11-10')
    expect(m.dueReading).toBe(15000)
    expect(m.remainingUnits).toBe(1200)
    expect(m.estDate).toBe('2026-12-06') // 45 km/day -> 26 days
    expect(m.dueDate).toBe('2027-04-01')
    expect(m.effectiveDate).toBe('2026-12-06')
    expect(m.status).toBe('ok')
  })
  it('is overdue once the meter passes the due reading', () => {
    const b2 = { ...bike, readings: [...bike.readings, { id: '3', date: '2026-11-20', value: 15100 }] }
    expect(maintInfo(s, b2, '2026-11-20').status).toBe('overdue')
  })
  it('a service record resets the baseline', () => {
    const s2 = { ...s, records: [{ id: 'r', date: '2026-11-20', reading: 15050 }] }
    const m = maintInfo(s2, bike, '2026-11-20')
    expect(m.dueReading).toBe(18050)
    expect(m.dueDate).toBe('2027-05-20')
  })
  it('flags lower readings', () => {
    expect(checkReading(bike, '2026-11-15', 13000).ok).toBe(false)
  })
})

describe('subscriptions and reminders', () => {
  it('renews from the anchor day', () => {
    const s: Subscription = { id: 's', name: 'X', amount: 100, cycleEvery: 1, cycleUnit: 'month', nextRenewal: '2026-01-31', anchorDay: 31, status: 'active', reminders: [1], payments: [], createdAt: '' }
    const r1 = renewSub(s, '2026-01-31'); expect(r1.nextRenewal).toBe('2026-02-28')
    expect(renewSub(r1).nextRenewal).toBe('2026-03-31')
  })
  it('fires each reminder once', () => {
    const st = emptyState()
    st.tasks = [task({ dueDate: '2026-03-10', reminders: [7, 1] })]
    const a = generateNotifications(st, '2026-03-04')
    expect(a).toHaveLength(1)
    st.notifications = a
    expect(generateNotifications(st, '2026-03-05')).toHaveLength(0)
    expect(generateNotifications(st, '2026-03-09')).toHaveLength(1)
  })
})
