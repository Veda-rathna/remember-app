import { describe, expect, it } from 'vitest'
import { applyProposals, autoSchedule } from './autoschedule.js'
import { bills, goalInfo, monthReport, processAutopay } from './bills.js'
import { briefText, dailyBrief } from './brief.js'
import { advance, newTimer, pause, ranSoFar, remaining, start } from './focus.js'
import { checkIn, heatmap, streak } from './habits.js'
import { weekReview } from './review.js'
import { allTags, normTag, searchAll } from './search.js'
import { emptyState } from './store.js'
import type { Habit, Subscription, Task } from './types.js'

const REF = '2026-12-14' // Monday
let n = 0
const task = (p: Partial<Task>): Task => ({ id: 't' + n++, title: 'x', priority: 'medium', status: 'active', reminders: [], history: [], createdAt: '2026-12-01', ...p })
const habit = (p: Partial<Habit>): Habit => ({ id: 'h' + n++, name: 'Gym', color: '#0ff', target: 1, log: {}, createdAt: '2026-11-01', ...p })

describe('habits', () => {
  it('counts a streak and keeps it while today is still open', () => {
    const h = habit({ log: { '2026-12-11': 1, '2026-12-12': 1, '2026-12-13': 1 } })
    expect(streak(h, REF).current).toBe(3)
    expect(streak(checkIn(h, REF), REF).current).toBe(4)
    expect(streak(habit({ log: { '2026-12-11': 1, '2026-12-13': 1 } }), REF)).toEqual({ current: 1, best: 1 })
  })
  it('skips days the habit is not planned on', () => {
    // Mon/Wed/Fri habit: Fri 11, Wed 9, Mon 7 done; weekend in between does not break it
    const h = habit({ days: [1, 3, 5], log: { '2026-12-07': 1, '2026-12-09': 1, '2026-12-11': 1 } })
    expect(streak(h, REF).current).toBe(3)
  })
  it('needs the full count for multi-count habits', () => {
    let h = habit({ name: 'Water', target: 3 })
    h = checkIn(checkIn(h, REF), REF)
    expect(h.log[REF]).toBe(2)
    expect(streak(h, REF).current).toBe(0)
    h = checkIn(h, REF)
    expect(streak(h, REF).current).toBe(1)
    expect(checkIn(h, REF, -1).log[REF]).toBe(2)
  })
  it('builds a Monday-first heatmap', () => {
    const cols = heatmap([habit({ log: { [REF]: 1 } })], REF, 4)
    expect(cols).toHaveLength(4)
    expect(cols[3][0]).toMatchObject({ date: REF, level: 4 })
    expect(cols[3][6].future).toBe(true)
  })
})

describe('auto-schedule', () => {
  const st = emptyState()
  st.tasks = [
    task({ id: 'meet', title: 'Meeting', dueDate: REF, dueTime: '09:00', durationMin: 60 }),
    task({ id: 'low', title: 'Low thing', priority: 'low', durationMin: 30 }),
    task({ id: 'urgent', title: 'Urgent report', priority: 'urgent', dueDate: '2026-12-15', durationMin: 90 }),
    task({ id: 'bill', title: 'EB bill', amount: 1200, dueDate: REF }),
  ]
  const o = { from: REF, days: 3, workStart: '09:00', workEnd: '12:00', gapMin: 10, nowMin: 7 * 60 }
  it('places the most important first, around existing blocks, with a gap', () => {
    const r = autoSchedule(st, o)
    expect(r.placed.map((p) => p.taskId)).toEqual(['urgent', 'low'])
    expect(r.placed[0]).toMatchObject({ date: REF, time: '10:15', durationMin: 90 })
    expect(r.placed[1]).toMatchObject({ date: '2026-12-15', time: '09:00' })
  })
  it('respects the current time and working days', () => {
    const r = autoSchedule(st, { ...o, nowMin: 11 * 60, workDays: [2, 3] })
    expect(r.placed[0].date).toBe('2026-12-15')
  })
  it('reports tasks that do not fit', () => {
    const big = { ...st, tasks: [task({ id: 'big', title: 'Big', durationMin: 400 })] }
    expect(autoSchedule(big, o).unplaced[0].why).toMatch(/Longer/)
  })
  it('keeps a later due date as the deadline when applied', () => {
    const t = task({ id: 'a', dueDate: '2026-12-20' })
    const [x] = applyProposals([t], [{ taskId: 'a', title: '', date: REF, time: '10:00', durationMin: 30, late: false, reason: '' }])
    expect(x).toMatchObject({ dueDate: REF, dueTime: '10:00', durationMin: 30, deadline: '2026-12-20' })
  })
})

describe('daily brief', () => {
  it('summarises the day and what is left', () => {
    const st = emptyState()
    st.tasks = [
      task({ title: 'Stand-up', dueDate: REF, dueTime: '09:30', durationMin: 30 }),
      task({ title: 'Site visit', dueDate: REF, dueTime: '15:00', durationMin: 60 }),
      task({ title: 'Call plumber', dueDate: REF }),
      task({ title: 'Old thing', dueDate: '2026-12-10' }),
      task({ title: 'EB bill', dueDate: '2026-12-16', amount: 1200, autopay: true, recurrence: { every: 1, unit: 'month', anchor: 'schedule' } }),
    ]
    st.habits = [habit({ name: 'Reading' })]
    const b = dailyBrief(st, REF)
    expect(b.timed.map((t) => t.time)).toEqual(['09:30', '15:00'])
    expect(b.overdue[0].title).toBe('Old thing')
    expect(b.bills[0]).toMatchObject({ label: 'EB bill', autopay: true })
    const m = briefText(b, 'morning')!
    expect(m.body).toMatch(/2 scheduled: 9:30/)
    expect(m.body).toMatch(/1 on autopay/)
    const e = briefText(b, 'evening', 14 * 60)!
    expect(e.body).toMatch(/Site visit/)
    expect(e.body).not.toMatch(/Stand-up/)
    expect(e.body).toMatch(/Reading/)
    st.tasks = []
    st.habits = []
    expect(briefText(dailyBrief(st, REF), 'evening')).toBeNull()
  })
})

describe('weekly review', () => {
  it('counts done vs planned, missed items and time per category', () => {
    const st = emptyState()
    st.tasks = [
      task({ title: 'Done on time', status: 'done', categoryId: 'health', dueTime: '07:00', durationMin: 45, history: [{ id: 'c1', dueDate: REF, doneDate: REF }] }),
      task({ title: 'Missed', dueDate: '2026-12-15' }),
      task({ title: 'Later', dueDate: '2026-12-19' }),
    ]
    st.focusSessions = [{ id: 's', title: 'x', start: new Date(2026, 11, 16, 10).toISOString(), minutes: 50, completed: true, categoryId: 'education' }]
    const r = weekReview(st, REF, '2026-12-17')
    expect(r).toMatchObject({ planned: 3, done: 1, onTime: 1, focusMin: 50 })
    expect(r.missed.map((m) => m.title)).toEqual(['Missed'])
    expect(r.byCategory.map((c) => [c.id, c.focusMin, c.taskMin])).toEqual([['education', 50, 0], ['health', 0, 45]])
  })
})

describe('bills, report and goals', () => {
  const sub = (p: Partial<Subscription>): Subscription => ({ id: 's' + n++, name: 'Broadband', amount: 700, cycleEvery: 1, cycleUnit: 'month', nextRenewal: '2026-11-05', status: 'active', reminders: [], payments: [], createdAt: '2026-01-01', ...p })
  it('records autopay renewals and bills that came due', () => {
    const st = emptyState()
    st.subscriptions = [sub({ autopay: true }), sub({ name: 'Manual' })]
    st.tasks = [task({ title: 'EB', amount: 1200, autopay: true, dueDate: '2026-12-05', recurrence: { every: 1, unit: 'month', anchor: 'schedule' } })]
    const paid = processAutopay(st, REF)
    expect(paid.map((p) => p.date)).toEqual(['2026-11-05', '2026-12-05', '2026-12-05'])
    expect(st.subscriptions[0].nextRenewal).toBe('2027-01-05')
    expect(st.subscriptions[1].payments).toHaveLength(0)
    expect(st.tasks[0]).toMatchObject({ dueDate: '2027-01-05' })
    expect(st.tasks[0].history[0]).toMatchObject({ cost: 1200, notes: 'Autopay' })
    expect(processAutopay(st, REF)).toHaveLength(0)
    expect(bills(st).map((b) => b.name)).toEqual(['Manual', 'Broadband', 'EB'])
  })
  it('builds a monthly report with category changes', () => {
    const st = emptyState()
    st.manualExpenses = [
      { id: 'a', date: '2026-12-02', amount: 500, categoryId: 'food' },
      { id: 'b', date: '2026-12-03', amount: 300, categoryId: 'transport' },
      { id: 'c', date: '2026-11-10', amount: 200, categoryId: 'food' },
    ]
    st.incomes = [{ id: 'i', name: 'Salary', type: 'salary', amount: 1000, active: true, receipts: [{ id: 'r', date: '2026-12-01', amount: 1000 }], createdAt: REF }]
    const r = monthReport(st, '2026-12')
    expect(r).toMatchObject({ income: 1000, spent: 800, saved: 200, prevSpent: 200 })
    expect(r.byCat[0]).toMatchObject({ id: 'food', amount: 500, prev: 200 })
    expect(r.daily).toHaveLength(31)
    expect(r.daily[1]).toBe(500)
  })
  it('works out what a goal needs per month', () => {
    const g = { id: 'g', name: 'Bike', target: 60000, targetDate: '2027-06-14', color: '#0ff', createdAt: REF, deposits: [{ id: 'd', date: '2026-12-01', amount: 12000 }] }
    const i = goalInfo(g, REF)
    expect(i).toMatchObject({ saved: 12000, left: 48000 })
    expect(i.perMonth).toBe(8000)
    expect(i).toMatchObject({ late: false, eta: null }) // too new to judge pace
    const old = { ...g, deposits: [{ id: 'd', date: '2026-10-01', amount: 3000 }] }
    const j = goalInfo(old, REF)
    expect(j.late).toBe(true)
  })
})

describe('search and tags', () => {
  it('finds items across the app and filters by tag', () => {
    const st = emptyState()
    st.tasks = [task({ id: 'a', title: 'Pay property tax', tags: ['home', 'tax'] }), task({ id: 'b', title: 'Taxi booking', notes: 'airport' })]
    st.assets = [{ id: 'x', name: 'Splendor bike', type: 'vehicle', readings: [], createdAt: REF, identifier: 'TN 38' }]
    expect(searchAll(st, 'tax').map((h) => h.id)).toEqual(['a', 'b'])
    expect(searchAll(st, '#tax').map((h) => h.id)).toEqual(['a'])
    expect(searchAll(st, 'airport')[0].id).toBe('b')
    expect(searchAll(st, 'tn 38')[0]).toMatchObject({ kind: 'asset', tab: 'assets' })
    expect(normTag('#Home Repair!')).toBe('home-repair')
    expect(allTags(st)[0]).toEqual({ tag: 'home', count: 1 })
  })
})

describe('focus timer', () => {
  const s = { focusMin: 25, shortBreakMin: 5, longBreakMin: 15 }
  it('runs, pauses and logs only the time actually spent', () => {
    let t = start(newTimer(s, 'task1'), 0)
    expect(remaining(t, 60_000)).toBe(24 * 60_000)
    t = pause(t, 10 * 60_000)
    expect(ranSoFar(t, 99 * 60_000)).toBe(10 * 60_000)
    t = start(t, 20 * 60_000)
    const r = advance(t, s, 25 * 60_000, false, { id: 'task1', title: 'Report' })
    expect(r.session).toMatchObject({ taskId: 'task1', minutes: 15, completed: false })
    expect(r.timer.mode).toBe('focus')
  })
  it('gives a long break after four rounds', () => {
    let t = newTimer(s)
    const modes: string[] = []
    for (let i = 0; i < 8; i++) {
      t = start(t, 0)
      const r = advance(t, s, t.leftMs, true)
      t = r.timer
      modes.push(t.mode)
    }
    expect(modes).toEqual(['short', 'focus', 'short', 'focus', 'short', 'focus', 'long', 'focus'])
  })
})
