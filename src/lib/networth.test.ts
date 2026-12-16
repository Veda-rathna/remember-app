import { describe, expect, it } from 'vitest'
import { assetValue, monthlySeries, netWorth, snapshotIfDue } from './networth'
import { emptyState } from './state'
import type { Asset, State } from './types'

const base = (): State => structuredClone(emptyState())
const asset = (p: Partial<Asset>): Asset => ({ id: 'a', name: 'A', type: 'vehicle', readings: [], createdAt: '2020-01-01', ...p })
const acct = (id: string, balance: number, liability = false, asOf = '2026-12-01') => ({ id, name: id, kind: (liability ? 'loan' : 'bank') as 'loan' | 'bank', balance, asOf, liability, createdAt: asOf })

describe('net worth', () => {
  it('adds every part', () => {
    const st = base()
    st.accounts = [acct('b', 1000), acct('l', 300, true), { ...acct('x', 99), archived: true }]
    st.savingsGoals = [{ id: 'g', name: 'g', target: 1, color: '#fff', createdAt: '2026-01-01', deposits: [{ id: '1', date: '2026-01-01', amount: 500 }, { id: '2', date: '2026-01-02', amount: -100 }] }]
    st.trades = [{ id: 't', symbol: 'X', market: 'stocks', side: 'long', qty: 10, entryPrice: 10, lastPrice: 12, entryDate: '2026-01-01', createdAt: '2026-01-01' }]
    st.people = [{ id: 'p', name: 'P', entries: [{ id: 'e', kind: 'lent', amount: 200, date: '2026-01-01' }] }, { id: 'q', name: 'Q', entries: [{ id: 'f', kind: 'borrowed', amount: 50, date: '2026-01-01' }] }] as State['people']
    st.assets = [asset({ type: 'property', purchasePrice: 5000 })]
    const n = netWorth(st, '2026-12-16')
    expect(n.parts).toEqual({ accounts: 1000, savings: 400, trading: 120, owedToYou: 200, youOwe: 50, assets: 5000, loans: 300 })
    expect(n.assets).toBe(6720)
    expect(n.liabilities).toBe(350)
    expect(n.total).toBe(6370)
  })
  it('does not double count a goal kept in an account', () => {
    const st = base()
    st.accounts = [acct('b', 1000)]
    st.savingsGoals = [{ id: 'g', name: 'g', target: 1, color: '#fff', createdAt: '2026-01-01', accountId: 'b', deposits: [{ id: '1', date: '2026-01-01', amount: 500 }] }]
    expect(netWorth(st, '2026-12-16').total).toBe(1000)
  })
  it('counts a short trade as profit or loss only', () => {
    const st = base()
    st.trades = [{ id: 't', symbol: 'X', market: 'stocks', side: 'short', qty: 10, entryPrice: 100, lastPrice: 90, entryDate: '2026-01-01', createdAt: '2026-01-01' }]
    expect(netWorth(st, '2026-12-16').parts.trading).toBe(100)
  })
  it('marks old balances stale', () => {
    const st = base()
    st.accounts = [acct('b', 10, false, '2026-10-01'), acct('c', 10)]
    const r = netWorth(st, '2026-12-16').rows
    expect(r.find((x) => x.key === 'b')?.stale).toBe(true)
    expect(r.find((x) => x.key === 'c')?.stale).toBe(false)
  })
})

describe('asset value', () => {
  const car = asset({ purchaseDate: '2024-01-01', purchasePrice: 100000 })
  it('depreciates but never below zero', () => {
    const v = assetValue(car, '2026-01-01', true)
    expect(v).toBeGreaterThan(72000); expect(v).toBeLessThan(72500)
    expect(assetValue(asset({ type: 'electronics', purchaseDate: '1990-01-01', purchasePrice: 100 }), '2026-01-01', true)).toBeGreaterThanOrEqual(0)
  })
  it('keeps property at its price', () => expect(assetValue(asset({ type: 'property', purchaseDate: '2010-01-01', purchasePrice: 500 }), '2026-01-01', true)).toBe(500))
  it('respects noDepreciation and the setting', () => {
    expect(assetValue({ ...car, noDepreciation: true }, '2026-01-01', true)).toBe(100000)
    expect(assetValue(car, '2026-01-01', false)).toBe(100000)
  })
  it('uses current value first', () => expect(assetValue({ ...car, currentValue: 42 }, '2026-01-01', true)).toBe(42))
})

describe('snapshots', () => {
  it('stores last month once', () => {
    const st = base()
    st.accounts = [acct('b', 1000, false, '2026-11-15')]
    const s = snapshotIfDue(st, '2026-12-16')
    expect(s?.id).toBe('2026-11'); expect(s?.total).toBe(1000)
    st.netWorthSnaps.push(s!)
    expect(snapshotIfDue(st, '2026-12-20')).toBeNull()
    expect(snapshotIfDue(st, '2027-01-02')?.id).toBe('2026-12')
  })
  it('stores nothing without data', () => expect(snapshotIfDue(base(), '2026-12-16')).toBeNull())
  it('wraps the year', () => { const st = base(); st.accounts = [acct('b', 1)]; expect(snapshotIfDue(st, '2027-01-05')?.id).toBe('2026-12') })
  it('builds an ordered series ending with the live month', () => {
    const st = base()
    st.accounts = [acct('b', 900)]
    const mk = (id: string, total: number) => ({ id, date: id + '-01', total, assets: total, liabilities: 0, parts: {} })
    st.netWorthSnaps = [mk('2026-11', 800), mk('2026-09', 500), mk('2026-12', 1)]
    const s = monthlySeries(st, '2026-12-16')
    expect(s.map((p) => p.month)).toEqual(['2026-09', '2026-11', '2026-12'])
    expect(s[2]).toEqual({ month: '2026-12', total: 900, live: true })
    expect(monthlySeries(st, '2026-12-16', 2)).toHaveLength(2)
  })
})

describe('first month', () => {
  it('does not save last month for a brand-new account', async () => {
    const { snapshotIfDue, hadDataBefore } = await import('./networth')
    const { emptyState } = await import('./state')
    const st = emptyState()
    st.accounts = [{ id: 'a', name: 'Bank', kind: 'bank', balance: 1000, asOf: '2026-12-10', liability: false, createdAt: '2026-12-10' }]
    expect(hadDataBefore(st, '2026-12-01')).toBe(false)
    expect(snapshotIfDue(st, '2026-12-16')).toBeNull()
    st.accounts[0].createdAt = '2026-11-20'
    expect(snapshotIfDue(st, '2026-12-16')?.id).toBe('2026-11')
  })
})
