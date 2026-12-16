import { describe, expect, it } from 'vitest'
import { autoSchedule, defaultAutoOptions } from './autoschedule.js'
import { estimateStats, focusMinutesFor, padFactor } from './estimates.js'
import { emptyState } from './store.js'
import type { Completion, Task } from './types.js'

const comp = (e: number, a: number, doneDate = '2026-12-10'): Completion => ({ id: Math.random().toString(), dueDate: doneDate, doneDate, estimateMin: e, actualMin: a })
const task = (o: Partial<Task> = {}): Task => ({ id: 't', title: 'T', priority: 'medium', status: 'active', dueDate: '2026-12-20', reminders: [], history: [], createdAt: '2026-12-01', ...o })

describe('estimates', () => {
  it('sums focus since the last completion', () => {
    const st = emptyState()
    st.tasks = [task({ history: [comp(30, 30, '2026-12-05')] })]
    const f = (day: string, minutes: number) => ({ id: day, taskId: 't', title: 'T', start: day + 'T10:00:00.000Z', minutes, completed: true })
    st.focusSessions = [f('2026-12-04', 25), f('2026-12-06', 25), f('2026-12-07', 10)]
    expect(focusMinutesFor(st, 't')).toBe(35)
    expect(focusMinutesFor(st, 't', '2026-12-01')).toBe(60)
    expect(focusMinutesFor(st, 'none')).toBe(0)
  })
  it('computes ratio and by-area, ignoring incomplete pairs and out-of-range', () => {
    const st = emptyState()
    st.tasks = [task({ areaId: 'home', history: [comp(30, 45), comp(20, 30), { ...comp(10, 0), actualMin: undefined }, comp(10, 99, '2026-11-01')] })]
    const s = estimateStats(st, '2026-12-01', '2026-12-31')
    expect(s).toMatchObject({ count: 2, estimateMin: 50, actualMin: 75, ratio: 1.5 })
    expect(s.byArea).toEqual([{ areaId: 'home', ratio: 1.5, count: 2 }])
  })
  it('pads only with enough samples, the setting on, clamped', () => {
    const st = emptyState()
    st.tasks = [task({ history: [1, 2, 3, 4].map(() => comp(10, 30)) })]
    st.settings.estimatePad = true
    expect(padFactor(st)).toBe(1)
    st.tasks[0].history.push(comp(10, 30))
    expect(padFactor(st)).toBe(2)
    st.settings.estimatePad = false
    expect(padFactor(st)).toBe(1)
    st.tasks[0].history = Array.from({ length: 5 }, () => comp(10, 5))
    st.settings.estimatePad = true
    expect(padFactor(st)).toBe(1)
  })
  it('auto-plan stretches durations rounded up to 5 min', () => {
    const st = emptyState()
    st.tasks = [task({ id: 'x', durationMin: 30, dueDate: undefined, history: Array.from({ length: 5 }, () => comp(10, 14)) })]
    st.settings.estimatePad = true
    const o = { ...defaultAutoOptions(st, new Date('2026-12-16T08:00:00')), nowMin: undefined }
    expect(autoSchedule(st, o).placed[0].durationMin).toBe(45)
  })
})
