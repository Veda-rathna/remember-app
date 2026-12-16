import { describe, expect, it } from 'vitest'
import { briefText, dailyBrief } from './brief.js'
import { emptyState } from './store.js'
import type { Budget, IncomeSource, Renewal, Task } from './types.js'

const REF = '2026-12-14'
let n = 0
const task = (p: Partial<Task>): Task => ({ id: 'bt' + n++, title: 'x', priority: 'medium', status: 'active', reminders: [], history: [], createdAt: '2026-12-01', ...p })
const income = (p: Partial<IncomeSource>): IncomeSource => ({ id: 'i' + n++, name: 'Salary', type: 'salary', amount: 100000, active: true, receipts: [], createdAt: '2026-01-01', ...p } as IncomeSource)
const spend = (st: ReturnType<typeof emptyState>, rows: [string, number, string?][]) => {
  st.manualExpenses = rows.map(([date, amount, categoryId], k) => ({ id: 'x' + k, date, amount, categoryId: categoryId ?? 'food' }))
}

describe('morning money', () => {
  it('shows money left when there is income', () => {
    const st = emptyState()
    st.incomes = [income({ receipts: [{ id: 'p1', date: '2026-12-01', amount: 100000 }] })]
    spend(st, [['2026-12-05', 20000]])
    st.tasks = [task({ title: 'Rent', dueDate: '2026-12-20', amount: 10000 })]
    const b = dailyBrief(st, REF)
    expect(b.money).toMatchObject({ income: 100000, spent: 20000, billsLeft: 10000, left: 70000, hasIncome: true })
    expect(briefText(b, 'morning')!.body).toMatch(/Money left this month: .*70,000/)
  })
  it('uses spent wording without income', () => {
    const st = emptyState()
    spend(st, [['2026-12-05', 4500]])
    const b = dailyBrief(st, REF)
    expect(b.money.hasIncome).toBe(false)
    expect(briefText(b, 'morning')!.body).toMatch(/Spent this month: .*4,500/)
  })
  it('counts a salary not yet received as expected', () => {
    const st = emptyState()
    st.incomes = [income({ every: 1, unit: 'month', nextDate: '2026-12-28' })]
    const b = dailyBrief(st, REF)
    expect(b.money).toMatchObject({ income: 100000, incomeExpected: 100000 })
  })
  it('includes autopay bills and stops at month end', () => {
    const st = emptyState()
    st.tasks = [
      task({ title: 'EB bill', dueDate: '2026-12-20', amount: 1200, autopay: true }),
      task({ title: 'Next month', dueDate: '2027-01-02', amount: 5000 }),
    ]
    expect(dailyBrief(st, REF).money.billsLeft).toBe(1200)
    st.tasks[0].dueDate = '2026-12-31'
    expect(dailyBrief(st, '2026-12-31').money.billsLeft).toBe(1200)
  })
  it('gives a per-day amount from the all-spending budget', () => {
    const st = emptyState()
    const b: Budget = { id: 'b', name: 'All', amount: 16000, period: 'month', createdAt: '2026-01-01' }
    st.budgets = [b]
    expect(dailyBrief(st, '2026-12-16').money.perDay).toBe(1000)
  })
  it('hides money when showMoney is false', () => {
    const st = emptyState()
    spend(st, [['2026-12-05', 4500]])
    const b = dailyBrief(st, REF)
    expect(briefText(b, 'morning', 0, 'INR', false)!.body).not.toMatch(/month/)
  })
})

describe('morning lines', () => {
  it('keeps at most 4 lines in priority order', () => {
    const st = emptyState()
    st.tasks = [
      task({ title: 'Site visit', dueDate: REF, dueTime: '09:30', durationMin: 30 }),
      task({ title: 'Call bank', dueDate: REF }),
      task({ title: 'EB bill', dueDate: '2026-12-16', amount: 1200 }),
    ]
    spend(st, [['2026-12-05', 9200]])
    st.budgets = [{ id: 'b', name: 'Food', categoryId: 'food', amount: 10000, period: 'month', createdAt: '2026-01-01' }]
    const r: Renewal = { id: 'r', title: 'Bike insurance', kind: 'insurance', expires: '2026-12-19', reminders: [], history: [], createdAt: '2026-01-01' } as Renewal
    st.renewals = [r]
    const b = dailyBrief(st, REF)
    expect(b.budgets[0]).toMatchObject({ name: 'Food', pct: 92, state: 'warn' })
    expect(b.renewals[0]).toMatchObject({ title: 'Bike insurance', days: 5 })
    const lines = briefText(b, 'morning')!.body.split('\n')
    expect(lines).toHaveLength(4)
    expect(lines[0]).toMatch(/scheduled/)
    expect(lines[1]).toMatch(/due today/)
    expect(lines[2]).toMatch(/Bills this week/)
    expect(lines[3]).toMatch(/Spent this month/)
  })
  it('lists budgets and renewals when there is room', () => {
    const st = emptyState()
    spend(st, [['2026-12-05', 9200]])
    st.budgets = [{ id: 'b', name: 'Food', categoryId: 'food', amount: 10000, period: 'month', createdAt: '2026-01-01' }]
    st.renewals = [{ id: 'r', title: 'Bike insurance', kind: 'insurance', expires: '2026-12-19', reminders: [], history: [], createdAt: '2026-01-01' } as Renewal]
    const body = briefText(dailyBrief(st, REF), 'morning')!.body
    expect(body).toMatch(/Food budget 92% used/)
    expect(body).toMatch(/Bike insurance expires in 5 days/)
  })
})
