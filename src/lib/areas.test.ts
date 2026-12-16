import { describe, expect, it } from 'vitest'
import { deleteArea } from './areas.js'
import { advance, newTimer, start } from './focus.js'
import { parseEntry } from './quick.js'
import { emptyState } from './store.js'

const REF = '2026-12-14'

describe('quick @area', () => {
  it('sets areaId on a task and removes the token', () => {
    const p = parseEntry('Book checkup @health tomorrow', REF, emptyState())
    expect(p.kind).toBe('task')
    if (p.kind === 'task') { expect(p.areaId).toBe('health'); expect(p.title).toBe('Book checkup') }
  })
  it('matches the start of a name, case-insensitive', () => {
    const p = parseEntry('Update CV @Car tomorrow', REF, emptyState())
    if (p.kind === 'task') expect(p.areaId).toBe('career')
  })
  it('ignores unknown words and sets it on habits', () => {
    const p = parseEntry('Gym 6am daily @health', REF, emptyState())
    expect(p.kind).toBe('habit')
    if (p.kind === 'habit') expect(p.areaId).toBe('health')
    const q = parseEntry('Call @zzz tomorrow', REF, emptyState())
    if (q.kind === 'task') expect(q.areaId).toBeUndefined()
  })
})

describe('deleteArea', () => {
  it('removes the area and clears areaId everywhere', () => {
    const s = emptyState()
    s.tasks = [{ id: 't', title: 'x', priority: 'medium', status: 'active', reminders: [], history: [], createdAt: REF, areaId: 'home' }, { id: 'u', title: 'y', priority: 'medium', status: 'active', reminders: [], history: [], createdAt: REF, areaId: 'career' }]
    deleteArea(s, 'home')
    expect(s.lifeAreas.some((a) => a.id === 'home')).toBe(false)
    expect(s.tasks[0].areaId).toBeUndefined()
    expect(s.tasks[1].areaId).toBe('career')
  })
})

describe('focus session area', () => {
  it('copies the task area', () => {
    const t = start(newTimer({ focusMin: 25 }, 't1'), 0)
    const { session } = advance(t, { focusMin: 25 }, 25 * 60_000, true, { id: 't1', title: 'Write', areaId: 'career' })
    expect(session?.areaId).toBe('career')
  })
})
