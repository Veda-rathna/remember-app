import { describe, expect, it } from 'vitest'
import { agoText, bumpPending, lostChangesBody, offlineShort, offlineText, pendingAfterPush, shouldAdoptSw } from './offline'
import { applyUploaded, base64Size, drain, dropAttachment, hasAttachment, makeEntry, pendingAttachment, type OutboxEntry } from './outbox'
import { emptyState } from './state'
import type { Attachment, State } from './types'

describe('pending counter', () => {
  it('counts edits and resets after a push', () => {
    expect(bumpPending(bumpPending(0))).toBe(2)
    expect(pendingAfterPush(5, false)).toBe(0)
    expect(pendingAfterPush(5, true)).toBe(5)
  })
})

describe('offline texts', () => {
  it('mentions the count only when there is one', () => {
    expect(offlineText(0)).toBe("Offline. You can keep working; changes sync when you're back online.")
    expect(offlineText(1)).toBe("Offline. 1 change saved on this phone, they will sync when you're back online.")
    expect(offlineText(3)).toContain('3 changes')
    expect(offlineShort(2)).toContain('2 changes')
    expect(lostChangesBody(3)).toMatch(/^3 changes have not reached the server yet/)
    expect(lostChangesBody(1)).toMatch(/^1 change has not/)
    expect(lostChangesBody(0)).toMatch(/^Some changes/)
  })
  it('says how long ago', () => {
    const now = Date.parse('2026-01-01T12:00:00Z')
    expect(agoText(undefined, now)).toBe('not yet')
    expect(agoText('2026-01-01T11:59:40Z', now)).toBe('just now')
    expect(agoText('2026-01-01T11:58:00Z', now)).toBe('2 minutes ago')
    expect(agoText('2026-01-01T11:59:00Z', now)).toBe('1 minute ago')
    expect(agoText('2026-01-01T09:00:00Z', now)).toBe('3 hours ago')
    expect(agoText('2025-12-29T12:00:00Z', now)).toBe('3 days ago')
  })
})

describe('adopting a copy saved by the service worker', () => {
  const entry = { data: {}, rev: 5, dirty: false, syncedBySw: true }
  it('adopts when the worker saved newer, identical data', () => {
    expect(shouldAdoptSw({ rev: 4, dirty: true }, entry, true)).toBe(true)
  })
  it('does not adopt otherwise', () => {
    expect(shouldAdoptSw({ rev: 4, dirty: true }, null, true)).toBe(false)
    expect(shouldAdoptSw({ rev: 4, dirty: true }, { ...entry, syncedBySw: false }, true)).toBe(false)
    expect(shouldAdoptSw({ rev: 4, dirty: true }, { ...entry, dirty: true }, true)).toBe(false)
    expect(shouldAdoptSw({ rev: 5, dirty: true }, entry, true)).toBe(false)
    expect(shouldAdoptSw({ rev: 4, dirty: false }, entry, true)).toBe(false)
    expect(shouldAdoptSw({ rev: 4, dirty: true }, entry, false)).toBe(false)
  })
})

describe('outbox', () => {
  const e: OutboxEntry = makeEntry({ id: 'f1', userId: 'u', name: 'bill.pdf', type: 'application/pdf', data: 'QUJDRA==', target: { kind: 'task', id: 't1' }, now: '2026-01-01T00:00:00Z' })
  const withTask = (): State => {
    const s = emptyState()
    s.tasks = [{ id: 't1', title: 'Pay', attachments: [pendingAttachment(e, base64Size(e.data)), { id: 'x', name: 'old', type: 'a', size: 1, addedAt: '' }] } as unknown as State['tasks'][number]]
    return s
  }
  const server: Attachment = { id: 'srv9', name: 'bill.pdf', type: 'application/pdf', size: 4, addedAt: '2026-01-01T00:01:00Z' }

  it('measures base64 size', () => { expect(base64Size('QUJDRA==')).toBe(4) })
  it('replaces the pending attachment with the server one', () => {
    const s = withTask()
    expect(hasAttachment(s, 'f1')).toBe(true)
    const n = applyUploaded(s, 'f1', server)
    expect(n.tasks[0].attachments!.map((a) => a.id)).toEqual(['srv9', 'x'])
    expect(n.tasks[0].attachments![0].pending).toBeUndefined()
    expect(hasAttachment(n, 'f1')).toBe(false)
    expect(s.tasks[0].attachments![0].pending).toBe(true)
  })
  it('drops a pending attachment', () => {
    expect(dropAttachment(withTask(), 'f1').tasks[0].attachments!.map((a) => a.id)).toEqual(['x'])
  })
  it('uploads in order, stops when offline, drops files the server refuses', async () => {
    const mk = (id: string) => ({ ...e, id })
    const log: string[] = []
    const removed: string[] = []
    const r = await drain([mk('a'), mk('b'), mk('c'), mk('d')], {
      wanted: (id) => id !== 'a',
      upload: async (x) => { if (x.id === 'b') throw Object.assign(new Error('Too big'), { status: 413 }); if (x.id === 'd') throw Object.assign(new Error('x'), { status: 0 }); return { ...server, id: 'S' + x.id } },
      uploaded: (id, a) => log.push(`${id}>${a.id}`),
      dropped: (x) => log.push(`drop ${x.id}`),
      remove: async (id) => { removed.push(id) },
    })
    expect(log).toEqual(['drop b', 'c>Sc'])
    expect(removed).toEqual(['a', 'b', 'c'])
    expect(r).toEqual({ uploaded: 1, left: 1 })
  })
})
