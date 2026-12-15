import { describe, expect, it } from 'vitest'
import { closeTrade, expenseShares, groupBalances, groupTotal, memberInUse, memberSummary, myGroupShare, parseQuickExpense, peopleTotals, personBalance, settleUp, tradePnl, tradeStats } from './ledger'
import { expenses } from './engine'
import { emptyState } from './state'
import type { ExpenseGroup, GroupExpense, MoneyPerson, Trade } from './types'

const person = (entries: MoneyPerson['entries']): MoneyPerson => ({ id: 'p', name: 'Ravi', entries, createdAt: '2026-12-01' })
const e = (kind: MoneyPerson['entries'][number]['kind'], amount: number, date = '2026-12-01') => ({ id: kind + amount + date, date, kind, amount })

describe('people', () => {
  it('lent and repaid', () => {
    expect(personBalance(person([e('lent', 5000), e('repaid', 2000)]))).toBe(3000)
  })
  it('borrowed makes you owe them, paying back clears it', () => {
    expect(personBalance(person([e('borrowed', 1500)]))).toBe(-1500)
    expect(personBalance(person([e('borrowed', 1500), e('paid', 1500)]))).toBe(0)
  })
  it('both ways net out', () => {
    expect(personBalance(person([e('lent', 1000), e('borrowed', 300)]))).toBe(700)
  })
  it('totals split owed to me and I owe', () => {
    const a = person([e('lent', 1000)]), b = { ...person([e('borrowed', 400)]), id: 'q' }, c = { ...person([e('lent', 50), e('repaid', 50)]), id: 'r' }
    expect(peopleTotals([a, b, c])).toEqual({ owedToMe: 1000, iOwe: 400 })
  })
  it('keeps paise exact', () => {
    expect(personBalance(person([e('lent', 0.1), e('lent', 0.2)]))).toBe(0.3)
  })
})

const grp = (expenses: GroupExpense[], members = ['me', 'a', 'b']): ExpenseGroup => ({
  id: 'g', name: 'Ooty trip', members: members.map((id) => ({ id, name: id })), expenses, countMyShare: true, createdAt: '2026-12-01',
})
const x = (amount: number, paidBy: string, more: Partial<GroupExpense> = {}): GroupExpense => ({ id: `x${amount}${paidBy}`, date: '2026-12-10', title: 'Thing', amount, paidBy, kind: 'expense', ...more })

describe('groups', () => {
  it('splits equally among everyone by default, parts add up', () => {
    const s = expenseShares(x(100, 'me'), ['me', 'a', 'b'])
    expect(s).toEqual({ me: 33.34, a: 33.33, b: 33.33 })
    expect(Object.values(s).reduce((n, v) => n + v, 0)).toBeCloseTo(100, 6)
  })
  it('splits among chosen members only', () => {
    expect(expenseShares(x(900, 'a', { among: ['a', 'b'] }), ['me', 'a', 'b'])).toEqual({ a: 450, b: 450 })
  })
  it('exact shares win', () => {
    expect(expenseShares(x(1000, 'me', { shares: { me: 700, a: 300 } }), ['me', 'a', 'b'])).toEqual({ me: 700, a: 300 })
  })
  it('balances: payer is owed, others owe', () => {
    const g = grp([x(3000, 'me'), x(600, 'a')])
    expect(groupBalances(g)).toEqual({ me: 1800, a: -600, b: -1200 })
    expect(Object.values(groupBalances(g)).reduce((n, v) => n + v, 0)).toBeCloseTo(0, 6)
  })
  it('settlement moves money between two people', () => {
    const g = grp([x(3000, 'me'), { id: 's', date: '2026-12-11', title: 'Settle', amount: 1000, paidBy: 'b', to: 'me', kind: 'settle' }])
    expect(groupBalances(g)).toEqual({ me: 1000, a: -1000, b: 0 })
  })
  it('settle up uses few payments and clears everyone', () => {
    const net = { me: 1800, a: -600, b: -1200 }
    const t = settleUp(net)
    expect(t).toEqual([{ from: 'b', to: 'me', amount: 1200 }, { from: 'a', to: 'me', amount: 600 }])
    const after = { ...net }
    for (const p of t) { after[p.from as keyof typeof after] += p.amount; after[p.to as keyof typeof after] -= p.amount }
    expect(Object.values(after).every((v) => Math.abs(v) < 0.001)).toBe(true)
  })
  it('settle up with several creditors', () => {
    const t = settleUp({ me: 500, a: 500, b: -700, c: -300 })
    expect(t.reduce((n, p) => n + p.amount, 0)).toBe(1000)
    expect(t.length).toBeLessThanOrEqual(3)
  })
  it('settle up on uneven paise', () => {
    const g = grp([x(100, 'me')])
    const t = settleUp(groupBalances(g))
    expect(t.reduce((n, p) => n + p.amount, 0)).toBeCloseTo(66.66, 2)
  })
  it('totals, my share and member summary', () => {
    const g = grp([x(3000, 'me'), x(600, 'a', { among: ['a', 'me'] }), { id: 's', date: '2026-12-11', title: 'Settle', amount: 500, paidBy: 'b', to: 'me', kind: 'settle' }])
    expect(groupTotal(g)).toBe(3600)
    expect(myGroupShare(g)).toBe(1300)
    expect(memberSummary(g)).toEqual({ paid: { me: 3000, a: 600 }, share: { me: 1300, a: 1300, b: 1000 } })
  })
  it('a solo group is all yours, with nothing to settle', () => {
    const g = grp([x(1200, 'me'), x(300, 'me')], ['me'])
    expect(myGroupShare(g)).toBe(1500)
    expect(settleUp(groupBalances(g))).toEqual([])
    const st = emptyState()
    st.groups = [g]
    expect(expenses(st).filter((e) => e.source === 'group').reduce((n, e) => n + e.amount, 0)).toBe(1500)
  })
  it('knows when a member is in use', () => {
    const g = grp([x(600, 'a', { among: ['a', 'me'] })])
    expect(memberInUse(g, 'a')).toBe(true)
    expect(memberInUse(g, 'b')).toBe(false)
  })
  it('my share counts as spending only when the group says so', () => {
    const st = emptyState()
    st.groups = [grp([x(3000, 'a')])]
    expect(expenses(st).filter((e) => e.source === 'group').map((e) => e.amount)).toEqual([1000])
    st.groups[0].countMyShare = false
    expect(expenses(st).some((e) => e.source === 'group')).toBe(false)
  })
})

describe('quick entry', () => {
  it('reads title and amount either way round', () => {
    expect(parseQuickExpense('Dinner 1800')).toEqual({ title: 'Dinner', amount: 1800 })
    expect(parseQuickExpense('1800 dinner at hotel')).toEqual({ title: 'dinner at hotel', amount: 1800 })
    expect(parseQuickExpense('Petrol 2.5k')).toEqual({ title: 'Petrol', amount: 2500 })
    expect(parseQuickExpense('Room ₹ 4,500')).toEqual({ title: 'Room', amount: 4500 })
    expect(parseQuickExpense('Hotel 1.2 lakh')).toEqual({ title: 'Hotel', amount: 120000 })
    expect(parseQuickExpense('Bus for 4 people 800')).toEqual({ title: 'Bus for 4 people', amount: 800 })
    expect(parseQuickExpense('450')).toEqual({ title: 'Expense', amount: 450 })
  })
  it('refuses text with no amount', () => {
    expect(parseQuickExpense('dinner')).toBeNull()
    expect(parseQuickExpense('  ')).toBeNull()
    expect(parseQuickExpense('dinner 0')).toBeNull()
  })
})

const trade = (more: Partial<Trade>): Trade => ({ id: 't', symbol: 'TCS', market: 'stocks', side: 'long', qty: 10, entryPrice: 100, entryDate: '2026-11-01', createdAt: '2026-11-01', ...more })

describe('trading', () => {
  it('long and short profit after charges', () => {
    expect(tradePnl(trade({ exitPrice: 120, fees: 20 }))).toBe(180)
    expect(tradePnl(trade({ side: 'short', exitPrice: 90, fees: 10 }))).toBe(90)
    expect(tradePnl(trade({ side: 'short', exitPrice: 110 }))).toBe(-100)
  })
  it('open trade uses the last price, or nothing without one', () => {
    expect(tradePnl(trade({ lastPrice: 105 }))).toBe(50)
    expect(tradePnl(trade({}))).toBeUndefined()
  })
  it('closing part of a trade splits it and keeps charges fair', () => {
    const { closed, open } = closeTrade(trade({ fees: 20 }), 4, 130, '2026-12-01', 5, 'new')
    expect(closed).toMatchObject({ id: 'new', qty: 4, exitPrice: 130, fees: 13 })
    expect(open).toMatchObject({ id: 't', qty: 6, fees: 12 })
    expect(tradePnl(closed)).toBe(107)
  })
  it('closing the whole trade keeps its id', () => {
    const { closed, open } = closeTrade(trade({ fees: 20, lastPrice: 99 }), 10, 90, '2026-12-01', 5, 'new')
    expect(open).toBeUndefined()
    expect(closed).toMatchObject({ id: 't', exitPrice: 90, fees: 25, lastPrice: undefined })
  })
  it('stats', () => {
    const s = tradeStats([
      trade({ id: '1', exitPrice: 120, exitDate: '2026-11-20' }),
      trade({ id: '2', exitPrice: 90, exitDate: '2026-12-02' }),
      trade({ id: '3', exitPrice: 150, exitDate: '2026-12-05', symbol: 'infy' }),
      trade({ id: '4', lastPrice: 110 }),
      trade({ id: '5' }),
    ])
    expect(s.realized).toBe(600)
    expect(s.unrealized).toBe(100)
    expect(s.unpriced).toBe(1)
    expect(s.openCount).toBe(2)
    expect(s.openInvested).toBe(2000)
    expect(s.winRate).toBeCloseTo(2 / 3)
    expect(s.best).toBe(500)
    expect(s.worst).toBe(-100)
    expect(s.profitFactor).toBe(7)
    expect(s.byMonth).toEqual([{ month: '2026-11', pnl: 200 }, { month: '2026-12', pnl: 400 }])
    expect(s.bySymbol[0]).toEqual({ symbol: 'INFY', pnl: 500, trades: 1 })
  })
})

describe('search', () => {
  it('finds people, groups, group expenses and trades', async () => {
    const { searchAll } = await import('./search')
    const st = emptyState()
    st.people = [person([e('lent', 500)])]
    st.groups = [grp([x(1800, 'me', { title: 'Dinner at Ooty' })])]
    st.trades = [trade({ id: 'tr', symbol: 'RELIANCE' })]
    expect(searchAll(st, 'ravi').map((h) => h.kind)).toEqual(['person'])
    expect(searchAll(st, 'ooty').map((h) => h.kind).sort()).toEqual(['expense', 'group'])
    expect(searchAll(st, 'reliance')[0]).toMatchObject({ kind: 'trade', tab: 'money', focus: 'tr' })
  })
})
