import { emptyState } from './state'
import type { State } from './types'

/** A small account used by the export tests. */
export function fixture(): State {
  const st = structuredClone(emptyState())
  st.categories = [{ id: 'c1', name: 'Food', color: '#fff' }, { id: 'c2', name: 'Travel', color: '#000' }]
  st.tasks = [
    { id: 't1', title: 'Pay rent', priority: 'high', status: 'active', dueDate: '2026-12-20', amount: 9000, autopay: true, recurrence: { every: 1, unit: 'month', anchor: 'schedule' }, reminders: [], history: [{ id: 'h1', dueDate: '2026-11-20', doneDate: '2026-12-02', cost: 9000 }], createdAt: '2026-01-01', categoryId: 'c1', tags: ['home'] },
    { id: 't2', title: 'Call bank', priority: 'low', status: 'done', reminders: [], history: [], createdAt: '2026-01-01', notes: 'Ask about card' },
  ]
  st.subscriptions = [{ id: 's1', name: 'Music', amount: 119, cycleEvery: 1, cycleUnit: 'month', nextRenewal: '2026-12-28', status: 'active', reminders: [], payments: [{ id: 'p1', date: '2026-12-05', amount: 119 }], createdAt: '2026-01-01' }]
  st.incomes = [{ id: 'i1', name: 'Salary', type: 'salary', amount: 50000, active: true, receipts: [{ id: 'r1', date: '2026-12-01', amount: 50000 }, { id: 'r2', date: '2026-10-01', amount: 50000 }], createdAt: '2026-01-01' }]
  st.manualExpenses = [
    { id: 'm1', date: '2026-12-03', amount: 500, categoryId: 'c1', note: 'Groceries' },
    { id: 'm2', date: '2026-12-10', amount: 1500, categoryId: 'c2', note: 'Taxi' },
    { id: 'm3', date: '2026-10-10', amount: 300, note: 'Old' },
  ]
  st.budgets = [{ id: 'b1', name: 'Food budget', categoryId: 'c1', amount: 2000, period: 'month', createdAt: '2026-01-01' }]
  st.savingsGoals = [{ id: 'g1', name: 'Bike', target: 10000, color: '#fff', deposits: [{ id: 'd1', date: '2026-11-01', amount: 2500 }], createdAt: '2026-01-01' }]
  st.people = [{ id: 'pe1', name: 'Asha', entries: [{ id: 'e1', date: '2026-12-01', kind: 'lent', amount: 400 }, { id: 'e2', date: '2026-12-05', kind: 'repaid', amount: 100 }], createdAt: '2026-01-01' }]
  st.groups = [{ id: 'gr1', name: 'Ooty', members: [{ id: 'me', name: 'You' }, { id: 'x', name: 'Ravi' }], countMyShare: true, createdAt: '2026-01-01',
    expenses: [{ id: 'ge1', date: '2026-12-08', title: 'Hotel', amount: 2000, paidBy: 'me', kind: 'expense', among: ['me', 'x'] }] }]
  st.trades = [{ id: 'tr1', symbol: 'INFY', market: 'stocks', side: 'long', qty: 10, entryPrice: 100, entryDate: '2026-12-01', exitPrice: 120, exitDate: '2026-12-09', fees: 10, createdAt: '2026-12-01' }]
  st.assets = [{ id: 'a1', name: 'Activa', type: 'vehicle', make: 'Honda', readings: [], purchasePrice: 80000, purchaseDate: '2024-01-01', currentValue: 60000, createdAt: '2024-01-01' }]
  st.renewals = [{ id: 'rn1', title: 'Activa insurance', kind: 'insurance', assetId: 'a1', expires: '2027-01-10', cost: 1500, reminders: [], history: [], createdAt: '2026-01-01' }]
  st.habits = [{ id: 'hb1', name: 'Walk', color: '#fff', target: 1, log: { '2026-12-15': 1, '2026-12-14': 1 }, createdAt: '2026-11-01' }]
  st.goals = [{ id: 'go1', name: 'Buy a bike', color: '#fff', savingsGoalId: 'g1', createdAt: '2026-01-01' }]
  st.accounts = [{ id: 'ac1', name: 'Bank', kind: 'bank', balance: 20000, asOf: '2026-12-10', liability: false, createdAt: '2026-01-01' }]
  st.netWorthSnaps = [{ id: '2026-11', date: '2026-12-01', total: 70000, assets: 75000, liabilities: 5000, parts: {} }]
  return st
}
