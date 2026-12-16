import { describe, expect, it } from 'vitest'
import { generateNotifications } from './engine.js'
import { budgetHint, budgetInfo, paceOver, suggestBudgets } from './finance.js'
import { emptyState } from './store.js'
import type { Budget, State } from './types.js'

const bud = (p: Partial<Budget> = {}): Budget => ({ id: 'b1', name: 'Food', categoryId: 'food', amount: 10000, period: 'month', createdAt: '2026-01-01', ...p })
const withSpend = (budgets: Budget[], spend: [string, number, string?][]): State => {
  const st = emptyState()
  st.budgets = budgets
  st.manualExpenses = spend.map(([date, amount, categoryId], k) => ({ id: 'e' + k, date, amount, categoryId: categoryId ?? 'food' }))
  return st
}

describe('budget warning level', () => {
  it('warns at a custom level', () => {
    const st = withSpend([bud({ warnAt: 0.6 })], [['2026-12-02', 6000]])
    expect(budgetInfo(st, st.budgets[0], '2026-12-31').state).toBe('warn')
    const st2 = withSpend([bud()], [['2026-12-02', 6000]])
    expect(budgetInfo(st2, st2.budgets[0], '2026-12-31').state).toBe('ok')
  })
  it('keeps the old :80 key when warnAt is not set, and uses the level otherwise', () => {
    const st = withSpend([bud()], [['2026-12-02', 8500]])
    expect(generateNotifications(st, '2026-12-02').map((n) => n.key)).toContain(`bud:b1:2026-12-01:80`)
    const st2 = withSpend([bud({ warnAt: 0.6 })], [['2026-12-02', 6500]])
    expect(generateNotifications(st2, '2026-12-02').map((n) => n.key)).toContain(`bud:b1:2026-12-01:60`)
  })
})

describe('pace alert', () => {
  it('never fires before day 6', () => {
    const st = withSpend([bud()], [['2026-12-03', 2000]])
    expect(paceOver(budgetInfo(st, st.budgets[0], '2026-12-05'), '2026-12-05')).toBe(false)
    expect(generateNotifications(st, '2026-12-05')).toHaveLength(0)
  })
  it('fires once per period', () => {
    const st = withSpend([bud()], [['2026-12-05', 5000]])
    const first = generateNotifications(st, '2026-12-10')
    expect(first).toHaveLength(1)
    expect(first[0].key).toBe('bud:b1:2026-12-01:pace')
    expect(first[0].title).toBe('Food: spending too fast')
    st.notifications = first
    expect(generateNotifications(st, '2026-12-11')).toHaveLength(0)
  })
})

describe('rollover', () => {
  it('carries unspent money from last month only, capped at one month', () => {
    const st = withSpend([bud({ rollover: true })], [['2026-11-10', 6000], ['2026-10-10', 0.01]])
    const info = budgetInfo(st, st.budgets[0], '2026-12-10')
    expect(info.carried).toBe(4000)
    expect(info.limit).toBe(14000)
    const none = withSpend([bud({ rollover: true })], [])
    expect(budgetInfo(none, none.budgets[0], '2026-12-10').limit).toBe(20000)
  })
  it('does not carry overspending and ignores non-monthly budgets', () => {
    const over = withSpend([bud({ rollover: true })], [['2026-11-10', 12000]])
    expect(budgetInfo(over, over.budgets[0], '2026-12-10').limit).toBe(10000)
    const wk = withSpend([bud({ rollover: true, period: 'week' })], [])
    expect(budgetInfo(wk, wk.budgets[0], '2026-12-10').limit).toBe(10000)
  })
})

describe('suggestBudgets', () => {
  it('averages the last 3 full months, skips small ones and rounds up to 500', () => {
    const st = withSpend([], [
      ['2026-09-01', 3000], ['2026-10-05', 3000], ['2026-11-05', 3300], ['2026-12-05', 99999],
      ['2026-09-06', 300, 'fuel'], ['2026-10-06', 300, 'fuel'], ['2026-11-06', 300, 'fuel'],
      ['2026-11-07', 100, 'health'],
    ])
    const { rows, fullMonths } = suggestBudgets(st, '2026-12-15')
    expect(fullMonths).toBe(3)
    expect(rows.map((r) => r.categoryId)).toEqual(['food', 'fuel'])
    expect(rows[0].avg).toBeCloseTo(3100)
    expect(rows[0].suggested).toBe(3500)
    expect(rows[1].suggested).toBe(500)
  })
  it('reports no full months for fresh data', () => {
    const st = withSpend([], [['2026-12-05', 3000]])
    expect(suggestBudgets(st, '2026-12-15')).toEqual({ rows: [], fullMonths: 0 })
  })
})

describe('budgetHint', () => {
  it('prefers the category budget over the all-spending one', () => {
    const st = withSpend([bud({ id: 'all', name: 'Everything', categoryId: undefined, amount: 50000 }), bud({ amount: 1000 })], [['2026-12-02', 360]])
    const h = budgetHint(st, 'food', 200, '2026-12-10')!
    expect(h.name).toBe('Food')
    expect(h.left).toBe(640)
    expect(h.after).toBe(440)
    expect(h.over).toBe(false)
    expect(h.daysLeft).toBe(22)
    expect(budgetHint(st, 'food', 900, '2026-12-10')!.over).toBe(true)
    expect(budgetHint(st, 'fuel', 100, '2026-12-10')!.name).toBe('Everything')
    expect(budgetHint(withSpend([], []), 'food', 1, '2026-12-10')).toBeNull()
  })
})
