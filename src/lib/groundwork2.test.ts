import { describe, expect, it } from 'vitest'
import { allItems } from './engine.js'
import { DEFAULT_AREAS, mapCategoriesToAreas } from './areas.js'
import { isParked, moveTask, openBlockers, pushCount, snoozeTask } from './taskflow.js'
import { emptyState, normalize } from './state.js'
import type { State, Task } from './types.js'

const task = (over: Partial<Task> = {}): Task =>
  ({ id: 'x', title: 'Task', priority: 'medium', status: 'active', reminders: [], history: [], createdAt: '2026-01-01', ...over }) as Task
const stateWith = (over: Partial<State>): State => ({ ...emptyState(), ...over })

describe('normalize with life areas', () => {
  it('returns the empty document with 9 areas and no templates for undefined input', () => {
    const n = normalize(undefined)
    expect(n.lifeAreas).toHaveLength(9)
    expect(n.lifeAreas.map((a) => a.id)).toEqual(DEFAULT_AREAS.map((a) => a.id))
    expect(n.templates).toEqual([])
  })

  it('gives an old state without lifeAreas the 9 areas and marks areas as mapped', () => {
    const old = {
      version: 1,
      tasks: [task({ id: 'h', categoryId: 'health' })],
      settings: { currency: 'INR', taskReminders: [0], subReminders: [7, 1], dismissedWarranty: [], onboarded: true },
    } as unknown as Partial<State>
    const n = normalize(old)
    expect(n.lifeAreas).toHaveLength(9)
    expect(n.settings.areasMapped).toBe(true)
    expect(n.tasks[0].areaId).toBe('health')
  })
})

describe('mapCategoriesToAreas', () => {
  const health = task({ id: 'h', categoryId: 'health' })
  const bills = task({ id: 'b', categoryId: 'bills' })
  const food = task({ id: 'f', categoryId: 'food' })
  const kept = task({ id: 'k', categoryId: 'bills', areaId: 'career' })

  it('maps categories to areas and leaves unmapped ones alone', () => {
    const n = mapCategoriesToAreas(stateWith({ tasks: [health, bills, food, kept] }))
    expect(n.tasks.find((t) => t.id === 'h')?.areaId).toBe('health')
    expect(n.tasks.find((t) => t.id === 'b')?.areaId).toBe('money')
    expect(n.tasks.find((t) => t.id === 'f')?.areaId).toBeUndefined()
    expect(n.tasks.find((t) => t.id === 'k')?.areaId).toBe('career')
  })

  it('does not mutate the input task objects', () => {
    const inputs = [task({ id: 'm1', categoryId: 'health' }), task({ id: 'm2', categoryId: 'bills' })]
    const st = stateWith({ tasks: inputs })
    mapCategoriesToAreas(st)
    expect(inputs[0].areaId).toBeUndefined()
    expect(inputs[1].areaId).toBeUndefined()
  })

  it('does nothing when run a second time', () => {
    const once = mapCategoriesToAreas(stateWith({ tasks: [health, bills, food, kept] }))
    const twice = mapCategoriesToAreas(once)
    expect(twice).toBe(once)
    expect(twice.tasks).toEqual(once.tasks)
  })
})

describe('moveTask and snoozeTask pushes', () => {
  const at = '2026-12-10T09:00:00.000Z'

  it('records a push only when the date gets later', () => {
    const t = task({ dueDate: '2026-12-10' })
    const later = moveTask(t, '2026-12-12', 'drag', at)
    expect(later.pushes).toEqual([{ from: '2026-12-10', to: '2026-12-12', at, how: 'drag' }])
    expect(pushCount(later)).toBe(1)

    const earlier = moveTask(t, '2026-12-08', 'drag', at)
    expect(earlier.pushes).toBeUndefined()
    expect(pushCount(earlier)).toBe(0)

    const same = moveTask(t, '2026-12-10', 'drag', at)
    expect(pushCount(same)).toBe(0)
    expect(t.pushes).toBeUndefined()
  })

  it('snoozeTask always records a push, even when the snooze date is earlier', () => {
    const t = task({ dueDate: '2026-12-20' })
    const s = snoozeTask(t, '2026-12-18', at)
    expect(s.snoozedUntil).toBe('2026-12-18')
    expect(s.dueDate).toBe('2026-12-20')
    expect(s.pushes).toEqual([{ from: '2026-12-20', to: '2026-12-18', at, how: 'snooze' }])
  })

  it('pushCount counts every recorded push', () => {
    let t = task({ dueDate: '2026-12-01' })
    t = moveTask(t, '2026-12-02', 'edit', at)
    t = snoozeTask(t, '2026-12-05', at)
    t = moveTask(t, '2026-12-09', 'tomorrow', at)
    expect(pushCount(t)).toBe(3)
    expect(pushCount(task())).toBe(0)
  })
})

describe('openBlockers and isParked', () => {
  const blocker = task({ id: 'a', title: 'Blocker', status: 'active' })
  const doneBlocker = task({ id: 'd', title: 'Done', status: 'done' })

  it('ignores done tasks and unknown ids', () => {
    const t = task({ id: 'x', blockedBy: ['a', 'd', 'missing'] })
    expect(openBlockers(t, [blocker, doneBlocker])).toEqual([blocker])
    expect(openBlockers(task({ blockedBy: ['d', 'missing'] }), [blocker, doneBlocker])).toEqual([])
    expect(openBlockers(task(), [blocker])).toEqual([])
  })

  it('is parked for inbox, someday, waiting and an open blocker', () => {
    const all = [blocker, doneBlocker]
    expect(isParked(task({ inbox: true }), all)).toBe(true)
    expect(isParked(task({ someday: true }), all)).toBe(true)
    expect(isParked(task({ waiting: { who: 'Plumber', since: '2026-12-01' } }), all)).toBe(true)
    expect(isParked(task({ blockedBy: ['a'] }), all)).toBe(true)
  })

  it('is not parked otherwise', () => {
    const all = [blocker, doneBlocker]
    expect(isParked(task({ dueDate: '2026-12-16' }), all)).toBe(false)
    expect(isParked(task({ blockedBy: ['d'] }), all)).toBe(false)
    expect(isParked(task({ blockedBy: ['missing'] }), all)).toBe(false)
  })
})

describe('allItems and inbox tasks', () => {
  it('leaves out an inbox task even when it has a due date', () => {
    const ref = '2026-12-16'
    const st = stateWith({
      tasks: [
        task({ id: 'in', title: 'Sort me', dueDate: ref, inbox: true }),
        task({ id: 'ok', title: 'Dated task', dueDate: ref }),
      ],
    })
    const items = allItems(st, ref)
    expect(items.some((i) => i.id === 'in')).toBe(false)
    expect(items.some((i) => i.id === 'ok')).toBe(true)
  })
})
