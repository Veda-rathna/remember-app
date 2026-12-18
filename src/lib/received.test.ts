import { describe, expect, it } from 'vitest'
import { incomeIn, receivedIn } from './finance'
import { sheets } from './exportData'
import { searchAll } from './search'
import { parseEntry, summarize } from './quick'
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

describe('typing it in plain words', () => {
  const p = (t: string) => parseEntry(t, '2026-12-18', emptyState())
  it('"Dad sent me money" is one-time received money, not income', () => {
    expect(p('Dad sent me 5000')).toMatchObject({ kind: 'received', type: 'onetime', from: 'Dad', amount: 5000, date: '2026-12-18', note: '' })
    expect(p('Amma sent 10k for rent')).toMatchObject({ kind: 'received', type: 'onetime', from: 'Amma', amount: 10000, note: 'Rent' })
    expect(p('got 2000 from Amma')).toMatchObject({ kind: 'received', type: 'onetime', from: 'Amma' })
    expect(p('Appa gave me 1500 yesterday')).toMatchObject({ kind: 'received', type: 'onetime', from: 'Appa', date: '2026-12-17' })
    expect(p('received 3000 from my brother')).toMatchObject({ kind: 'received', type: 'onetime', from: 'Brother' })
    expect(summarize(p('Dad sent me 5000'))).toBe('From Dad · ₹5,000 · 2026-12-18')
  })
  it('refunds, cashback, gifts and "X sent me"', () => {
    expect(p('Refund 1999 from Amazon')).toMatchObject({ kind: 'received', type: 'refund', from: 'Amazon' })
    expect(p('cashback 50')).toMatchObject({ kind: 'received', type: 'cashback', amount: 50 })
    expect(p('Gift from uncle 2000')).toMatchObject({ kind: 'received', type: 'gift', from: 'Uncle' })
    expect(p('Ravi sent me 500')).toMatchObject({ kind: 'received', type: 'onetime', from: 'Ravi' })
    expect(p('one time 3000 from Kumar')).toMatchObject({ kind: 'received', type: 'onetime', from: 'Kumar', note: '' })
  })
  it('salary and spending are unchanged', () => {
    expect(p('Salary 65000 credited').kind).toBe('income')
    expect(p('got 10000 from Infosys').kind).toBe('income')
    expect(p('gave 500 to Ravi').kind).toBe('expense')
    expect(p('Petrol 500').kind).toBe('expense')
  })
})
