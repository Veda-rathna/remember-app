import { describe, expect, it } from 'vitest'
import { monthReport, sheets, repeatText } from './exportData'
import { generateNotifications, backupDue } from './engine'
import { emptyState } from './state'
import { fixture } from './exportFixture'

const REF = '2026-12-16'

const by = (list: ReturnType<typeof sheets>, name: string) => list.find((s) => s.name === name)

describe('export sheets', () => {
  const list = sheets(fixture(), undefined, REF)
  it('skips empty sheets', () => {
    const names = list.map((s) => s.name)
    expect(names).toContain('Tasks')
    expect(sheets(emptyState(), undefined, REF)).toEqual([])
    const st = fixture(); st.renewals = []; st.trades = []
    expect(sheets(st, undefined, REF).map((s) => s.name)).not.toContain('Renewals')
  })
  it('shapes tasks and bills', () => {
    const t = by(list, 'Tasks')!
    expect(t.rows).toHaveLength(2)
    expect(t.rows[0]).toMatchObject({ title: 'Pay rent', category: 'Food', priority: 'High', due: '2026-12-20', repeat: 'Monthly', amount: 9000, tags: 'home' })
    const b = by(list, 'Bills')!
    expect(b.rows.map((r) => r.name)).toEqual(['Pay rent', 'Music'])
    expect(b.rows[0].autopay).toBe('Yes')
  })
  it('lists every kind of spending', () => {
    const e = by(list, 'Expenses')!
    // task cost, subscription payment, 3 manual, group share
    expect(e.rows).toHaveLength(6)
    expect(e.rows.find((r) => r.source === 'Group share')).toMatchObject({ amount: 1000 })
    expect(e.columns.find((c) => c.key === 'amount')?.type).toBe('money')
  })
  it('shapes the other sheets', () => {
    expect(by(list, 'Income')!.rows).toHaveLength(2)
    expect(by(list, 'Subscriptions')!.rows[0]).toMatchObject({ name: 'Music', cycle: '1 month' })
    expect(by(list, 'Budgets')!.rows[0]).toMatchObject({ limit: 2000, spent: 9500, left: -7500, warn: 80 })
    expect(by(list, 'Savings')!.rows[0]).toMatchObject({ saved: 2500, target: 10000 })
    expect(by(list, 'Owed')!.rows[0]).toMatchObject({ person: 'Asha', balance: 300 })
    expect(by(list, 'Owed entries')!.rows).toHaveLength(2)
    expect(by(list, 'Groups')!.rows[0]).toMatchObject({ group: 'Ooty', paidBy: 'You', kind: 'Expense' })
    expect(by(list, 'Trading')!.rows[0]).toMatchObject({ symbol: 'INFY', pnl: 190 })
    expect(by(list, 'Assets')!.rows[0]).toMatchObject({ make: 'Honda', value: 60000 })
    expect(by(list, 'Renewals')!.rows[0]).toMatchObject({ kind: 'Vehicle insurance', asset: 'Activa', status: 'Active' })
    expect(by(list, 'Habits')!.rows[0]).toMatchObject({ name: 'Walk', done: 2 })
    expect(by(list, 'Goals')!.rows[0]).toMatchObject({ name: 'Buy a bike', pct: 25 })
    const nw = by(list, 'Net worth')!.rows
    expect(nw.map((r) => r.month)).toEqual(['2026-11', '2026-12'])
  })
  it('honours the date range on money sheets only', () => {
    const r = sheets(fixture(), { from: '2026-12-01', to: '2026-12-31' }, REF)
    expect(by(r, 'Expenses')!.rows.every((x) => String(x.date).startsWith('2026-12'))).toBe(true)
    expect(by(r, 'Expenses')!.rows).toHaveLength(5)
    expect(by(r, 'Income')!.rows).toHaveLength(1)
    expect(by(r, 'Tasks')!.rows).toHaveLength(2)
    const none = sheets(fixture(), { from: '2020-01-01', to: '2020-01-31' }, REF)
    expect(by(none, 'Expenses')).toBeUndefined()
    expect(by(none, 'Tasks')).toBeDefined()
  })
  it('describes repeats', () => {
    expect(repeatText({ every: 2, unit: 'week', anchor: 'schedule' })).toBe('Every 2 weeks')
    expect(repeatText({ every: 1, unit: 'day', anchor: 'schedule', weekdays: [1, 2, 3, 4, 5] })).toBe('Weekdays')
  })
})

describe('month report', () => {
  it('adds up', () => {
    const r = monthReport(fixture(), '2026-12', REF)
    // rent 9000 + music 119 + groceries 500 + taxi 1500 + hotel share 1000
    expect(r.spent).toBe(12119)
    expect(r.income).toBe(50000)
    expect(r.byCategory.reduce((n, c) => n + c.amount, 0)).toBeCloseTo(r.spent, 2)
    expect(r.byCategory[0]).toMatchObject({ name: 'Food', amount: 9500 })
    expect(r.topExpenses[0].amount).toBe(9000)
    expect(r.budgets[0]).toMatchObject({ name: 'Food budget', spent: 9500 })
    expect(r.billsPaid.map((b) => b.name)).toEqual(['Pay rent', 'Music'])
    expect(r.billsDue.map((b) => b.name)).toEqual(['Pay rent', 'Music'])
    expect(r.netWorth).toBe(83800)
  })
  it('uses the saved snapshot for past months', () => {
    expect(monthReport(fixture(), '2026-11', REF).netWorth).toBe(70000)
    expect(monthReport(fixture(), '2026-10', REF).netWorth).toBeUndefined()
  })
})

describe('backup reminder', () => {
  it('asks once a month when the last backup is old', () => {
    const st = fixture()
    st.settings.lastBackup = '2026-10-01'
    const n = generateNotifications(st, REF).filter((x) => x.ref.kind === 'backup')
    expect(n).toHaveLength(1)
    expect(n[0]).toMatchObject({ key: 'backup:2026-12', title: 'Download a backup', body: 'It has been 76 days since your last backup.' })
    st.notifications = n
    expect(generateNotifications(st, REF).filter((x) => x.ref.kind === 'backup')).toHaveLength(0)
  })
  it('uses the newest of backup and export, honours Never, and skips empty accounts', () => {
    const st = fixture()
    st.settings.lastBackup = '2026-10-01'; st.settings.lastExport = '2026-12-10'
    expect(backupDue(st, REF)).toBeNull()
    st.settings.lastExport = undefined; st.settings.backupEvery = 0
    expect(backupDue(st, REF)).toBeNull()
    st.settings.backupEvery = 14; st.settings.lastBackup = undefined
    expect(backupDue(st, REF)).toBeNull() // no backup date at all: no reminder
    st.settings.lastBackup = '2026-10-01'
    expect(backupDue(st, REF)).toBe(76)
    expect(backupDue(emptyState(), REF)).toBeNull()
  })
})

describe('performance', () => {
  it('shapes 5,000 expenses in under 500 ms', () => {
    const st = fixture()
    for (let i = 0; i < 5000; i++) st.manualExpenses.push({ id: `x${i}`, date: `2026-${String((i % 12) + 1).padStart(2, '0')}-${String((i % 27) + 1).padStart(2, '0')}`, amount: i + 1, categoryId: i % 2 ? 'c1' : 'c2', note: `n${i}` })
    const t0 = performance.now()
    const out = sheets(st, undefined, REF)
    const ms = performance.now() - t0
    expect(out.find((s) => s.name === 'Expenses')!.rows.length).toBeGreaterThan(5000)
    expect(ms).toBeLessThan(500)
  })
})
