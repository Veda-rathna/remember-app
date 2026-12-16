import { describe, expect, it } from 'vitest'
import { allTemplates, fromTask, STARTER_TEMPLATES, toTask } from './templates.js'
import { emptyState } from './store.js'
import type { Task } from './types.js'

const task: Task = {
  id: 't1', title: ' Pay bills ', priority: 'high', status: 'done', dueDate: '2026-03-01', reminders: [1], notes: 'n',
  tags: ['home'], durationMin: 30, categoryId: 'c', areaId: 'a', history: [{ date: '2026-02-01' } as never], createdAt: '2026-01-01',
  steps: [{ id: 's1', title: 'Rent', done: true }, { id: 's2', title: 'Phone', done: false }],
}

describe('templates', () => {
  it('fromTask keeps the shape but not dates or progress', () => {
    const tpl = fromTask(task, 'Bills')
    expect(tpl).toMatchObject({ name: 'Bills', title: 'Pay bills', steps: ['Rent', 'Phone'], priority: 'high', notes: 'n', tags: ['home'], durationMin: 30, areaId: 'a', categoryId: 'c' })
    expect(tpl.starter).toBeUndefined()
  })
  it('fromTask falls back to the title for a blank name', () => {
    expect(fromTask(task, '  ').name).toBe('Pay bills')
  })
  it('toTask makes a fresh active task with undone steps and new ids', () => {
    const tpl = fromTask(task, 'Bills')
    const a = toTask(tpl, { dueDate: '2026-05-01', reminders: [0, 1] })
    const b = toTask(tpl)
    expect(a.status).toBe('active')
    expect(a.dueDate).toBe('2026-05-01')
    expect(b.dueDate).toBeUndefined()
    expect(a.reminders).toEqual([0, 1])
    expect(a.history).toEqual([])
    expect(a.steps?.map((s) => s.done)).toEqual([false, false])
    expect(a.id).not.toBe(b.id)
    expect(a.steps![0].id).not.toBe(b.steps![0].id)
  })
  it('has five starters with fixed ids', () => {
    expect(STARTER_TEMPLATES).toHaveLength(5)
    for (const s of STARTER_TEMPLATES) { expect(s.starter).toBe(true); expect(s.id.startsWith('starter-')).toBe(true); expect(s.steps.length).toBeGreaterThan(3) }
    expect(new Set(STARTER_TEMPLATES.map((s) => s.id)).size).toBe(5)
  })
  it('allTemplates lists user templates first and skips hidden starters', () => {
    const st = emptyState()
    st.templates = [fromTask(task, 'Mine')]
    expect(allTemplates(st)).toHaveLength(6)
    expect(allTemplates(st)[0].name).toBe('Mine')
    st.settings.hiddenStarters = ['starter-trip-packing']
    const names = allTemplates(st).map((t) => t.name)
    expect(names).toHaveLength(5)
    expect(names).not.toContain('Trip packing')
  })
})
