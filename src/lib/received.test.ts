import { describe, expect, it } from 'vitest'
import { incomeIn, receivedIn } from './finance'
import { sheets } from './exportData'
import { searchAll } from './search'
import { emptyState, normalize } from './state'

const st = () => {
  const s = emptyState()
  s.received = [
    { id: 'r1', date: '2026-12-02', amount: 5000, kind: 'gift', from: 'Uncle', note: 'Birthday', createdAt: '2026-12-02' },
    { id: 'r2', date: '2026-12-10', amount: 1999, kind: 'refund', from: 'Amazon', createdAt: '2026-12-10' },
    { id: 'r3', date: '2026-11-20', amount: 300, kind: 'cashback', createdAt: '2026-11-20' },
  ]
  return s
}

describe('received money (not income)', () => {
  it('lists entries in a range, newest first', () => {
    expect(receivedIn(st(), { from: '2026-12-01', to: '2026-12-31' }).map((x) => x.id)).toEqual(['r2', 'r1'])
  })
  it('is kept out of income', () => {
    expect(incomeIn(st(), { from: '2026-01-01', to: '2026-12-31' })).toEqual([])
  })
  it('old saved data without the list gets an empty one', () => {
    const old = emptyState() as unknown as Record<string, unknown>
    delete old.received
    expect(normalize(old as never).received).toEqual([])
    expect(receivedIn({ ...emptyState(), received: undefined } as never, { from: '2026-01-01', to: '2026-12-31' })).toEqual([])
  })
  it('exports a Received sheet', () => {
    const sh = sheets(st(), undefined, '2026-12-17').find((x) => x.name === 'Received')!
    expect(sh.rows.map((r) => [r.kind, r.from, r.amount])).toEqual([['Refund', 'Amazon', 1999], ['Gift', 'Uncle', 5000], ['Cashback', '', 300]])
    expect(sheets(st(), { from: '2026-12-01', to: '2026-12-31' }, '2026-12-17').find((x) => x.name === 'Received')!.rows).toHaveLength(2)
  })
  it('shows up in search', () => {
    const hits = searchAll(st(), 'uncle')
    expect(hits[0]).toMatchObject({ kind: 'received', id: 'r1', title: 'Gift from Uncle', tab: 'money', focus: 'r1' })
  })
})
