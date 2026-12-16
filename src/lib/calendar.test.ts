import { describe, expect, it } from 'vitest'
import { buildEvents, hourRange, isoWeek, layoutDay, moveTask, parseQuickAdd, stepView, viewRange, weekStart, type CalEvent } from './calendar.js'
import { emptyState } from './store.js'
import { clashesForTask, stateBlocks } from './schedule.js'
import type { Habit, Task } from './types.js'

const REF = '2026-12-14' // a Monday
const cats = [{ id: 'health', name: 'Health' }, { id: 'bills', name: 'Bills' }]
const task = (p: Partial<Task>): Task => ({ id: 't' + Math.random(), title: 'x', priority: 'medium', status: 'active', reminders: [], history: [], createdAt: REF, ...p })
const ev = (start: number, end: number, title = 'e'): CalEvent => ({ key: title + start, kind: 'task', refId: title, title, date: REF, start, end, color: '#fff', status: 'ok', recurring: false })

describe('ranges', () => {
  it('weeks start on Monday', () => {
    expect(weekStart('2026-12-17')).toBe('2026-12-14')
    expect(weekStart('2026-12-20')).toBe('2026-12-14')
    expect(viewRange('week', '2026-12-17').days).toHaveLength(7)
    expect(viewRange('month', '2026-12-17').from).toBe('2026-11-30')
  })
  it('steps months and iso weeks', () => {
    expect(stepView('month', '2026-01-31', 1)).toBe('2026-02-01')
    expect(isoWeek('2026-12-14')).toBe(51)
    expect(isoWeek('2027-01-01')).toBe(53)
  })
})

describe('events', () => {
  it('leaves Someday tasks off the calendar', () => {
    const st = emptyState()
    st.tasks = [task({ title: 'Idea', dueDate: REF, someday: true }), task({ title: 'Real', dueDate: REF })]
    expect(buildEvents(st, REF, REF, REF).map((e) => e.title)).toEqual(['Real'])
  })
  it('expands recurring timed tasks into blocks', () => {
    const st = emptyState()
    st.tasks = [task({ title: 'Gym', dueDate: REF, dueTime: '07:00', durationMin: 90, recurrence: { every: 1, unit: 'day', anchor: 'schedule' } })]
    const evs = buildEvents(st, REF, '2026-12-20', REF)
    expect(evs).toHaveLength(7)
    expect(evs[0]).toMatchObject({ start: 420, end: 510, title: 'Gym' })
  })
  it('projects subscriptions and shows completed tasks when asked', () => {
    const st = emptyState()
    st.subscriptions = [{ id: 's', name: 'Phone', amount: 1, cycleEvery: 1, cycleUnit: 'week', nextRenewal: REF, status: 'active', reminders: [], payments: [], createdAt: REF }]
    st.tasks = [task({ title: 'Old', status: 'done', dueDate: '2026-12-10', history: [{ id: 'h', dueDate: '2026-12-10', doneDate: '2026-12-10' }] })]
    expect(buildEvents(st, REF, '2026-12-28', REF).filter((e) => e.kind === 'subscription')).toHaveLength(3)
    expect(buildEvents(st, '2026-12-01', REF, REF, { showDone: true }).find((e) => e.done)?.title).toBe('Old')
  })
  it('puts timed habits on their planned days, and leaves untimed ones off', () => {
    const st = emptyState()
    const habit = (p: Partial<Habit>): Habit => ({ id: 'h' + Math.random(), name: 'Walk', color: '#8c9bff', target: 1, log: {}, createdAt: '2026-12-01', ...p })
    st.habits = [habit({ id: 'walk', time: '06:30', durationMin: 45, days: [1, 3, 5], log: { [REF]: 1 } }), habit({ name: 'Water', target: 8 })]
    const evs = buildEvents(st, '2026-12-10', '2026-12-20', REF)
    // Wed 16 and Fri 18 ahead; Mon 14 is done (hidden unless completed are shown); past days stay off
    expect(evs.map((e) => e.date)).toEqual(['2026-12-16', '2026-12-18'])
    expect(evs[0]).toMatchObject({ kind: 'habit', refId: 'walk', start: 390, end: 435, status: 'ok' })
    const withDone = buildEvents(st, '2026-12-10', '2026-12-20', REF, { showDone: true })
    expect(withDone.find((e) => e.date === REF)).toMatchObject({ done: true })
    expect(buildEvents(st, REF, '2026-12-20', REF, { habits: false })).toHaveLength(0)
    st.habits[0].archived = true
    expect(buildEvents(st, REF, '2026-12-20', REF)).toHaveLength(0)
  })
  it('counts timed habits as busy time for clash checks', () => {
    const st = emptyState()
    st.habits = [{ id: 'gym', name: 'Gym', color: '#fff', target: 1, log: {}, createdAt: REF, time: '07:00' }]
    expect(stateBlocks(st, REF, REF)).toEqual([{ taskId: 'habit:gym', title: 'Gym', date: REF, start: 420, end: 450 }])
    expect(clashesForTask(st, task({ dueDate: REF, dueTime: '07:15', durationMin: 30 }), REF)).toHaveLength(1)
    expect(clashesForTask(st, task({ dueDate: REF, dueTime: '07:30', durationMin: 30 }), REF)).toHaveLength(0)
  })
  it('lays out overlapping blocks side by side', () => {
    const p = layoutDay([ev(60, 120, 'a'), ev(90, 150, 'b'), ev(200, 260, 'c')])
    expect(p.find((x) => x.ev.title === 'a')).toMatchObject({ col: 0, cols: 2 })
    expect(p.find((x) => x.ev.title === 'b')).toMatchObject({ col: 1, cols: 2 })
    expect(p.find((x) => x.ev.title === 'c')).toMatchObject({ col: 0, cols: 1 })
  })
  it('widens the hour range to fit early events', () => {
    expect(hourRange([ev(300, 360)], false)).toEqual([5, 23])
    expect(hourRange([], true)).toEqual([0, 24])
  })
  it('moves a whole series by the dragged amount', () => {
    const t = task({ dueDate: REF, dueTime: '07:00', recurrence: { every: 1, unit: 'week', anchor: 'schedule' } })
    expect(moveTask(t, '2026-12-21', '2026-12-23', 600)).toMatchObject({ dueDate: '2026-12-16', dueTime: '10:00' })
  })
})

describe('quick add', () => {
  it('reads date, time, length, repeat and category', () => {
    expect(parseQuickAdd('Gym tomorrow 7pm 1h every week #health', REF, cats)).toMatchObject({
      title: 'Gym', date: '2026-12-15', time: '19:00', durationMin: 60, category: 'health', recurrence: { every: 1, unit: 'week' } })
  })
  it('reads time ranges and weekdays', () => {
    expect(parseQuickAdd('Team review fri 10-11:30am', REF)).toMatchObject({ title: 'Team review', date: '2026-12-18', time: '10:00', durationMin: 90 })
    expect(parseQuickAdd('Pay rent 5 jan !', REF)).toMatchObject({ title: 'Pay rent', date: '2027-01-05', priority: 'high' })
    expect(parseQuickAdd('call amma at 6', REF)).toMatchObject({ title: 'Call amma', date: REF, time: '18:00' })
    expect(parseQuickAdd('standup weekdays 9:30 15 min', REF)).toMatchObject({ title: 'Standup', time: '09:30', durationMin: 15, recurrence: { weekdays: [1, 2, 3, 4, 5] } })
  })
  it('keeps plain text as a title with no date', () => {
    expect(parseQuickAdd('buy milk', REF)).toEqual({ title: 'Buy milk' })
  })
})
