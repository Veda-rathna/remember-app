import { describe, expect, it } from 'vitest'
import { renewalStatus } from './engine.js'
import { groupRenewals, nextExpiry, renew, RENEWAL_KINDS } from './renewals.js'
import type { Renewal } from './types.js'

const ren = (over: Partial<Renewal> = {}): Renewal => ({ id: 'r1', title: 'Bike insurance', kind: 'insurance', expires: '2026-03-31', reminders: [30, 7, 1], history: [], createdAt: '2026-01-01', every: 1, unit: 'year', ...over })

describe('renew', () => {
  it('moves insurance by a year and records history', () => {
    const n = renew(ren({ snoozedUntil: '2026-03-30', notRenewing: true }), { date: '2026-03-20', cost: 5000 })
    expect(n.expires).toBe('2027-03-31')
    expect(n.cost).toBe(5000)
    expect(n.snoozedUntil).toBeUndefined()
    expect(n.notRenewing).toBeUndefined()
    expect(n.history).toHaveLength(1)
    expect(n.history[0]).toMatchObject({ date: '2026-03-20', expires: '2026-03-31', cost: 5000 })
  })
  it('moves PUC by 6 months', () => {
    expect(renew(ren({ kind: 'puc', every: 6, unit: 'month' }), { date: '2026-03-30' }).expires).toBe('2026-09-30')
  })
  it('uses a given expiry', () => {
    expect(renew(ren(), { date: '2026-03-30', expires: '2028-01-01' }).expires).toBe('2028-01-01')
  })
  it('throws without length or expiry', () => {
    const r = ren({ every: undefined, unit: undefined })
    expect(() => renew(r, { date: '2026-03-30' })).toThrow()
    expect(renew(r, { date: '2026-03-30', expires: '2027-01-01' }).expires).toBe('2027-01-01')
  })
  it('does not change the original', () => {
    const r = ren()
    renew(r, { date: '2026-03-30' })
    expect(r.expires).toBe('2026-03-31')
    expect(r.history).toHaveLength(0)
  })
  it('has default lengths', () => {
    expect(nextExpiry({ expires: '2026-01-01', every: RENEWAL_KINDS.rental.every, unit: RENEWAL_KINDS.rental.unit })).toBe('2026-12-01')
    expect(RENEWAL_KINDS.fastag.every).toBeUndefined()
  })
})

describe('groupRenewals', () => {
  it('groups and sorts', () => {
    const g = groupRenewals([
      ren({ id: 'a', expires: '2026-06-01' }), ren({ id: 'b', expires: '2026-04-20' }), ren({ id: 'c', expires: '2026-03-01' }),
      ren({ id: 'd', expires: '2026-04-05' }), ren({ id: 'e', expires: '2026-02-01', notRenewing: true }), ren({ id: 'f', expires: '2026-04-30' }),
    ], '2026-04-01')
    expect(g.expired.map((r) => r.id)).toEqual(['c'])
    expect(g.soon.map((r) => r.id)).toEqual(['d', 'b', 'f'])
    expect(g.later.map((r) => r.id)).toEqual(['a'])
    expect(g.notRenewing.map((r) => r.id)).toEqual(['e'])
  })
})

describe('renewalStatus boundaries', () => {
  it('today is soon, yesterday is expired', () => {
    expect(renewalStatus({ expires: '2026-04-01', reminders: [30, 7, 1] }, '2026-04-01')).toMatchObject({ days: 0, state: 'soon' })
    expect(renewalStatus({ expires: '2026-03-31', reminders: [30, 7, 1] }, '2026-04-01')).toMatchObject({ days: -1, state: 'expired' })
  })
})
