import { describe, expect, it } from 'vitest'
import { completeTask, generateNotifications, taskStatus } from './engine.js'
import {
  TEMPLATE_CSV, applyPlanSwitches, blankRow, buildPlan, defaultOptions, exportPlanCSV, findReplace, parseCSV, parseDate, parseDeadline,
  parseDuration, parseTime, planProgress, resolveRow, sheetToTable, shiftPlan, shiftRows, tableToRows,
} from './planImport.js'
import { clashesForTask, nextFreeSlot, occurrences, scheduleHealth, stepRecurrence } from './schedule.js'
import { emptyState } from './store.js'
import type { Task } from './types.js'

const task = (p: Partial<Task>): Task => ({ id: Math.random().toString(36), title: 'T', priority: 'medium', status: 'active', reminders: [0], history: [], createdAt: '2026-01-01', ...p })
const opts = { ...defaultOptions('2026-12-14'), startDate: '2026-12-14' } // a Monday

describe('CSV reading', () => {
  it('handles quotes, commas, CRLF, BOM and semicolons', () => {
    expect(parseCSV('﻿title,notes\r\n"Arrays, part 1","say ""hi"""\r\n')).toEqual([['title', 'notes'], ['Arrays, part 1', 'say "hi"']])
    expect(parseCSV('title;day\nDP;3\n')).toEqual([['title', 'day'], ['DP', '3']])
  })
  it('matches loose column names and keeps unknown columns as notes', () => {
    const { rows, mapped } = tableToRows([['Topic', 'Day No', 'Start Time', 'Duration (hours)', 'Difficulty'], ['Arrays', '1', '7 am', '1.5', 'Easy']])
    expect(mapped).toEqual(['title', 'day', 'time', 'duration', null])
    expect(rows[0]).toMatchObject({ title: 'Arrays', day: '1', time: '7 am', duration: '90', notes: 'Difficulty: Easy' })
  })
  it('reads the sample template', () => {
    const { rows } = tableToRows(parseCSV(TEMPLATE_CSV))
    expect(rows).toHaveLength(5)
    expect(rows.map((r) => resolveRow(r, { ...opts, deadlineMode: 'column' })).every((r) => r.ok)).toBe(true)
  })
  it('turns Excel dates and time fractions into text', () => {
    const t = sheetToTable([['title', 'date', 'time'], ['Strings', new Date(Date.UTC(2026, 11, 20)), 0.3125]])
    expect(t[1]).toEqual(['Strings', '2026-12-20', '07:30'])
  })
})

describe('cell parsing', () => {
  it('reads dates, times and durations in common forms', () => {
    expect(parseDate('20/12/2026')).toBe('2026-12-20')
    expect(parseDate('2026-12-20')).toBe('2026-12-20')
    expect(parseDate('20 Dec 2026')).toBe('2026-12-20')
    expect(parseDate('31/02/2026')).toBeNull()
    expect(parseTime('7:30 PM')).toBe('19:30')
    expect(parseTime('12am')).toBe('00:00')
    expect(parseTime('25:00')).toBeNull()
    expect(parseDuration('1h 30m')).toBe(90)
    expect(parseDuration('45 min')).toBe(45)
  })
  it('reads deadlines as same day, +N days or a full date', () => {
    expect(parseDeadline('18:00', '2026-12-15', '2026-12-14')).toBe('2026-12-15T18:00')
    expect(parseDeadline('+1 12:00', '2026-12-15', '2026-12-14')).toBe('2026-12-16T12:00')
    expect(parseDeadline('2026-12-20 9 pm', '2026-12-15', '2026-12-14')).toBe('2026-12-20T21:00')
  })
})

describe('resolving rows', () => {
  it('uses day numbers and weekday names from the start date', () => {
    expect(resolveRow(blankRow({ title: 'A', day: '3' }), opts).date).toBe('2026-12-16')
    expect(resolveRow(blankRow({ title: 'Revise', day: 'Sat' }), opts).date).toBe('2026-12-19')
  })
  it('flags invalid rows', () => {
    const r = resolveRow(blankRow({ title: '', day: 'x', time: '99', repeat: 'sometimes' }), opts)
    expect(r.ok).toBe(false)
    expect(Object.keys(r.errors).sort()).toEqual(['day', 'repeat', 'time', 'title'])
  })
  it('applies default time, length and deadline only when configured', () => {
    const row = blankRow({ title: 'A', day: '1' })
    expect(resolveRow(row, opts)).toMatchObject({ time: undefined, deadline: undefined })
    const r = resolveRow(row, { ...opts, defaultTime: '06:00', defaultDuration: 45, deadlineMode: 'default', deadlineDays: 1, deadlineTime: '10:00' })
    expect(r).toMatchObject({ time: '06:00', durationMin: 45, deadline: '2026-12-15T10:00' })
    expect(resolveRow(blankRow({ title: 'A', day: '1', deadline: '18:00' }), { ...opts, deadlineMode: 'off' }).deadline).toBeUndefined()
  })
})

describe('bulk edits', () => {
  it('shifts days and hours, and find/replace counts matches', () => {
    const rows = [blankRow({ title: 'Arrays', day: '1', time: '07:00' }), blankRow({ title: 'Arrays 2', date: '2026-12-20', time: '23:30' })]
    const out = shiftRows(rows, new Set(rows.map((r) => r.id)), 2, 1, opts)
    expect(out[0]).toMatchObject({ day: '3', time: '08:00' })
    expect(out[1]).toMatchObject({ date: '2026-12-22', time: '23:59' })
    const fr = findReplace(rows, 'title', 'arrays', 'Lists')
    expect(fr.count).toBe(2)
    expect(fr.rows[1].title).toBe('Lists 2')
  })
})

describe('plans', () => {
  const st = emptyState()
  const rows = [
    resolveRow(blankRow({ title: 'Arrays', day: '1', time: '07:00', duration: '60' }), opts),
    resolveRow(blankRow({ title: 'Revise', day: 'Sat', time: '10:00', repeat: 'weekly', category: 'Revision' }), opts),
  ]
  it('builds tasks, new categories and row repeats', () => {
    const { plan, tasks, newCats } = buildPlan('DSA', rows, opts, st.categories, { loop: false, repeatsOn: true })
    expect(tasks).toHaveLength(2)
    expect(tasks[0].recurrence).toBeUndefined()
    expect(tasks[1].recurrence).toMatchObject({ every: 1, unit: 'week' })
    expect(newCats.map((c) => c.name)).toEqual(['Revision'])
    expect(plan.cycleDays).toBe(7)
    expect(exportPlanCSV(plan, tasks, [...st.categories, ...newCats]).split('\r\n')[2]).toContain('Revise,2026-12-19,10:00')
  })
  it('switches repeats off and loop on, bringing done items back', () => {
    const { plan, tasks } = buildPlan('DSA', rows, opts, st.categories, { loop: false, repeatsOn: true })
    const done = tasks.map((t, i) => (i === 0 ? completeTask(t, '2026-12-14') : t))
    expect(done[0].status).toBe('done')
    const off = applyPlanSwitches({ ...plan, repeatsOn: false }, done, '2026-12-15')
    expect(off[1].recurrence).toBeUndefined()
    const looped = applyPlanSwitches({ ...plan, repeatsOn: false, loop: true }, done, '2026-12-15')
    expect(looped[0]).toMatchObject({ status: 'active', dueDate: '2026-12-21' })
    expect(planProgress(plan.id, done, '2026-12-15')).toMatchObject({ done: 1, total: 2 })
  })
  it('shifts open items and keeps missed ones overdue', () => {
    const { plan, tasks } = buildPlan('DSA', rows, opts, st.categories, { loop: false, repeatsOn: true })
    expect(taskStatus(tasks[0], '2026-12-16')).toBe('overdue')
    expect(shiftPlan(plan.id, tasks, 3)[0].dueDate).toBe('2026-12-17')
  })
  it('hides paused plan items from reminders', () => {
    const { plan, tasks } = buildPlan('DSA', rows, opts, st.categories, { loop: false, repeatsOn: true })
    const s = { ...emptyState(), plans: [{ ...plan, paused: true }], tasks }
    expect(generateNotifications(s, '2026-12-16')).toHaveLength(0)
    expect(generateNotifications({ ...s, plans: [plan] }, '2026-12-16').length).toBeGreaterThan(0)
  })
})

describe('deadlines', () => {
  it('a passed deadline makes a task overdue, a later one keeps it open', () => {
    expect(taskStatus(task({ dueDate: '2026-12-14', deadline: '2026-12-15T18:00' }), '2026-12-16')).toBe('overdue')
    expect(taskStatus(task({ dueDate: '2026-12-14', deadline: '2026-12-17' }), '2026-12-16')).not.toBe('overdue')
  })
  it('a repeating task carries its deadline forward', () => {
    const t = task({ dueDate: '2026-12-14', deadline: '2026-12-14T23:00', recurrence: { every: 1, unit: 'day', anchor: 'schedule' } })
    expect(completeTask(t, '2026-12-14').deadline).toBe('2026-12-15T23:00')
  })
})

describe('repeats and clashes', () => {
  it('weekday-only repeats skip the weekend', () => {
    const r = { every: 1, unit: 'day' as const, anchor: 'schedule' as const, weekdays: [1, 2, 3, 4, 5] }
    expect(stepRecurrence('2026-12-18', r)).toBe('2026-12-21') // Fri → Mon
    expect(occurrences({ dueDate: '2026-12-19', recurrence: { ...r, weekdays: [0, 6] } }, '2026-12-19', '2026-12-27')).toEqual(['2026-12-19', '2026-12-20', '2026-12-26', '2026-12-27'])
  })
  const st = emptyState()
  st.tasks = [task({ id: 'gym', title: 'Gym', dueDate: '2026-12-14', dueTime: '07:00', durationMin: 60, recurrence: { every: 1, unit: 'day', anchor: 'schedule' } })]
  it('finds overlaps, including with repeating items', () => {
    const c = clashesForTask(st, task({ id: 'x', title: 'DP', dueDate: '2026-12-18', dueTime: '07:30', durationMin: 30 }), '2026-12-14')
    expect(c).toHaveLength(1)
    expect(c[0].b.title).toBe('Gym')
    expect(clashesForTask(st, task({ id: 'y', dueDate: '2026-12-18', dueTime: '08:00', durationMin: 30 }), '2026-12-14')).toHaveLength(0)
  })
  it('suggests the next free slot', () => {
    expect(nextFreeSlot(st, task({ id: 'x', dueDate: '2026-12-18', dueTime: '07:30', durationMin: 30 }), '2026-12-14')).toEqual({ date: '2026-12-18', time: '08:00' })
  })
  it('the health meter rises with overlaps and packed days', () => {
    const calm = scheduleHealth(st, '2026-12-14', '2026-12-14', '2026-12-14')
    expect(calm.level).toBe('good')
    const busy = { ...st, tasks: [...st.tasks,
      task({ title: 'DSA', dueDate: '2026-12-14', dueTime: '07:30', durationMin: 60 }),
      task({ title: 'Mock', dueDate: '2026-12-14', dueTime: '07:45', durationMin: 60 })] }
    const h = scheduleHealth(busy, '2026-12-14', '2026-12-14', '2026-12-14')
    expect(h.overlaps).toBe(3)
    expect(h.level).toBe('bad')
    expect(h.score).toBeGreaterThan(calm.score)
  })
})
