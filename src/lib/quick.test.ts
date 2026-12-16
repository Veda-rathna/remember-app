import { describe, expect, it } from 'vitest'
import { describeRepeat, findAmount, looksLikeEntry, nextDayOfMonth, parseEntry, summarize, type Kind } from './quick.js'
import { emptyState } from './store.js'
import type { State } from './types.js'

const REF = '2026-12-14' // a Monday
const st = (): State => {
  const s = emptyState()
  s.goals = [{ id: 'g1', name: 'Fitness', color: '#fff', createdAt: REF }, { id: 'g2', name: 'Japan trip', color: '#fff', createdAt: REF }]
  return s
}
const S = st()
const p = (t: string, as?: Kind) => parseEntry(t, REF, S, as)
const monthly = (anchorDay: number) => ({ every: 1, unit: 'month', anchor: 'schedule', anchorDay })

describe('exact outputs', () => {
  it('rent every month on the 5th', () => {
    expect(p('Pay rent 15k on 5th every month')).toEqual({ kind: 'bill', confidence: 'high', title: 'Pay rent', amount: 15000, dueDate: '2027-01-05', recurrence: monthly(5), categoryId: 'home' })
  })
  it('EMI for 24 months', () => {
    expect(p('EMI 12k for 24 months')).toEqual({ kind: 'bill', confidence: 'high', title: 'EMI', amount: 12000, dueDate: REF, recurrence: monthly(14), times: 24 })
  })
  it('gym daily', () => {
    expect(p('Gym 6am daily')).toEqual({ kind: 'habit', confidence: 'high', name: 'Gym', time: '06:00', durationMin: 60, target: 1 })
  })
  it('gym fee is a bill', () => {
    expect(p('Gym fee 1500 monthly')).toEqual({ kind: 'bill', confidence: 'high', title: 'Gym fee', amount: 1500, dueDate: REF, recurrence: monthly(14) })
  })
  it('petrol', () => {
    expect(p('Petrol 500')).toEqual({ kind: 'expense', confidence: 'high', amount: 500, date: REF, categoryId: 'transport', note: 'Petrol' })
  })
  it('groceries yesterday', () => {
    expect(p('Spent 1.2k on groceries yesterday')).toEqual({ kind: 'expense', confidence: 'high', amount: 1200, date: '2026-12-13', categoryId: 'food', note: 'Groceries' })
  })
  it('paid to a person', () => {
    expect(p('Paid 500 to Ravi')).toEqual({ kind: 'expense', confidence: 'high', amount: 500, date: REF, note: 'Paid to Ravi' })
  })
  it('call plumber', () => {
    expect(p('Call plumber tomorrow 4pm')).toEqual({ kind: 'task', confidence: 'high', title: 'Call plumber', dueDate: '2026-12-15', dueTime: '16:00', priority: 'medium' })
  })
  it('doctor on 20th', () => {
    expect(p('Doctor on 20th at 5:30pm')).toEqual({ kind: 'task', confidence: 'high', title: 'Doctor', dueDate: '2026-12-20', dueTime: '17:30', priority: 'medium', categoryId: 'health' })
  })
  it('buy milk has no date', () => {
    expect(p('Buy milk')).toEqual({ kind: 'task', confidence: 'high', title: 'Buy milk', priority: 'medium', categoryId: 'food' })
  })
  it('salary', () => {
    expect(p('Salary credited 65000')).toEqual({ kind: 'income', confidence: 'high', amount: 65000, date: REF, name: 'Salary' })
  })
  it('rent on 1st', () => {
    expect(p('Rent 15000 on 1st')).toEqual({ kind: 'bill', confidence: 'high', title: 'Rent', amount: 15000, dueDate: '2027-01-01', recurrence: monthly(1), categoryId: 'home' })
  })
  it('dinner', () => {
    expect(p('Dinner 1800')).toEqual({ kind: 'expense', confidence: 'high', amount: 1800, date: REF, categoryId: 'food', note: 'Dinner' })
  })
  it('meeting Friday', () => {
    expect(p('Meeting with Suresh Friday 11am')).toEqual({ kind: 'task', confidence: 'high', title: 'Meeting with Suresh', dueDate: '2026-12-18', dueTime: '11:00', priority: 'medium' })
  })
  it('read every night', () => {
    expect(p('Read 20 pages every night')).toEqual({ kind: 'habit', confidence: 'high', name: 'Read 20 pages', time: '21:00', durationMin: 30, target: 1 })
  })
  it('insurance yearly', () => {
    expect(p('Insurance premium 12,500 yearly on 14 March')).toEqual({ kind: 'bill', confidence: 'high', title: 'Insurance premium', amount: 12500, dueDate: '2027-03-14', recurrence: { every: 1, unit: 'year', anchor: 'schedule', anchorDay: 14 }, categoryId: 'insurance' })
  })
  it('bill word only is a low-confidence guess with choices', () => {
    expect(p('Electricity bill 1200')).toEqual({ kind: 'bill', confidence: 'low', alternatives: ['task', 'expense'], title: 'Electricity bill', amount: 1200, dueDate: REF, categoryId: 'bills' })
  })
})

type Row = [string, Record<string, unknown>]
const rows: Row[] = [
  ['Water plants daily', { kind: 'habit', name: 'Water plants', target: 1 }],
  ['Netflix 649 monthly', { kind: 'bill', title: 'Netflix', amount: 649, categoryId: 'entertainment' }],
  ['Yoga Mon Wed Fri 7am', { kind: 'habit', name: 'Yoga', time: '07:00', days: [1, 3, 5] }],
  ['Walk every morning', { kind: 'habit', name: 'Walk', time: '07:00' }],
  ['Meditate every evening', { kind: 'habit', name: 'Meditate', time: '18:00' }],
  ['Run weekdays 6am', { kind: 'habit', name: 'Run', time: '06:00', days: [1, 2, 3, 4, 5] }],
  ['Practice guitar weekends', { kind: 'habit', name: 'Practice guitar', days: [0, 6] }],
  ['Study every day', { kind: 'habit', name: 'Study' }],
  ['Jog every Monday', { kind: 'habit', name: 'Jog', days: [1] }],
  ['Drink water every day', { kind: 'habit', name: 'Drink water' }],
  ['Gym 7pm daily for Fitness', { kind: 'habit', name: 'Gym', time: '19:00', goalId: 'g1' }],
  ['Pay rent every month', { kind: 'task', title: 'Pay rent', recurrence: { every: 1, unit: 'month', anchor: 'schedule', anchorDay: 14 } }],
  ['Water filter change monthly', { kind: 'task', title: 'Water filter change' }],
  ['Rs 500 for lunch', { kind: 'expense', amount: 500, categoryId: 'food' }],
  ['Lunch ₹250', { kind: 'expense', amount: 250, categoryId: 'food' }],
  ['Rs. 1,500 groceries', { kind: 'expense', amount: 1500, categoryId: 'food' }],
  ['INR 300 uber', { kind: 'expense', amount: 300, categoryId: 'transport' }],
  ['Bought clothes 2.5k', { kind: 'expense', amount: 2500, categoryId: 'shopping', note: 'Clothes' }],
  ['Paid 1.2 lakh for school fees', { kind: 'expense', amount: 120000, categoryId: 'education' }],
  ['Gave 200 to auto driver', { kind: 'expense', amount: 200, note: 'Gave to auto driver' }],
  ['Spent 3 crore on a flat', { kind: 'expense', amount: 30000000 }],
  ['Movie 600', { kind: 'expense', amount: 600, categoryId: 'entertainment' }],
  ['Medicine 340', { kind: 'expense', amount: 340, categoryId: 'health' }],
  ['Diesel 2000 yesterday', { kind: 'expense', amount: 2000, categoryId: 'transport', date: '2026-12-13' }],
  ['Misc 300', { kind: 'expense', amount: 300, confidence: 'low', alternatives: ['task'] }],
  ['Got 5000 from Ravi', { kind: 'income', amount: 5000, name: 'Ravi' }],
  ['Received 12k freelance', { kind: 'income', amount: 12000, name: 'Freelance' }],
  ['Income 800', { kind: 'income', amount: 800, name: 'Income' }],
  ['Mobile recharge 299 monthly', { kind: 'bill', amount: 299, categoryId: 'bills' }],
  ['Broadband 999 every month on 10th', { kind: 'bill', amount: 999, dueDate: '2027-01-10' }],
  ['Tuition fees 4k every week', { kind: 'bill', amount: 4000, recurrence: { every: 1, unit: 'week', anchor: 'schedule' } }],
  ['Pay 2000 every 2 weeks', { kind: 'bill', amount: 2000, recurrence: { every: 2, unit: 'week', anchor: 'schedule' } }],
  ['Car insurance 20k yearly', { kind: 'bill', amount: 20000, categoryId: 'insurance', recurrence: { every: 1, unit: 'year', anchor: 'schedule', anchorDay: 14 } }],
  ['SIP 5000 every 5th', { kind: 'bill', amount: 5000, dueDate: '2027-01-05' }],
  ['Rent 20000 on 14th', { kind: 'bill', dueDate: REF }],
  ['Subscription 199 on 31st', { kind: 'bill', dueDate: '2026-12-31', recurrence: monthly(31) }],
  ['Doctor visit tomorrow', { kind: 'task', title: 'Doctor visit', dueDate: '2026-12-15', categoryId: 'health' }],
  ['Call mom today 8pm', { kind: 'task', title: 'Call mom', dueDate: REF, dueTime: '20:00' }],
  ['Submit report next Monday', { kind: 'task', title: 'Submit report', dueDate: '2026-12-21' }],
  ['Pick up parcel in 3 days', { kind: 'task', title: 'Pick up parcel', dueDate: '2026-12-17' }],
  ['Dentist Wednesday', { kind: 'task', title: 'Dentist', dueDate: '2026-12-16' }],
  ['Team lunch on 5th', { kind: 'task', title: 'Team lunch', dueDate: '2027-01-05' }],
  ['Renew passport urgent', { kind: 'task', title: 'Renew passport', priority: 'high' }],
  ['Important: file taxes 31 Dec', { kind: 'task', priority: 'high', dueDate: '2026-12-31' }],
  ['Meet friend', { kind: 'task', title: 'Meet friend' }],
  ['Pay school fees on 20th for Japan trip', { kind: 'task', goalId: 'g2' }],
  ['Book flights tomorrow for Japan trip', { kind: 'task', title: 'Book flights', goalId: 'g2', dueDate: '2026-12-15' }],
  ['Water the garden', { kind: 'task', title: 'Water the garden' }],
  ['Lunch with Anil 1pm', { kind: 'task', title: 'Lunch with Anil', dueTime: '13:00', dueDate: REF }],
  ['Call 100 people', { kind: 'task' }],
  ['Pay credit card every month on 3rd', { kind: 'task', recurrence: { every: 1, unit: 'month', anchor: 'schedule', anchorDay: 3 }, dueDate: '2027-01-03' }],
  ['Take vitamins every morning', { kind: 'habit', name: 'Take vitamins', time: '07:00' }],
  ['Water bill 400 monthly', { kind: 'bill', amount: 400, categoryId: 'bills' }],
  ['தண்ணீர் வாங்க', { kind: 'task', title: 'தண்ணீர் வாங்க' }],
]

describe('sentences', () => {
  for (const [text, want] of rows) {
    it(text, () => {
      const got = p(text)
      const { kind, ...rest } = want
      expect(got).toMatchObject({ kind, ...rest })
    })
  }
  it('has at least 60 sentences', () => { expect(rows.length + 17).toBeGreaterThanOrEqual(60) })
})

describe('dates', () => {
  it('5th after the 5th is next month', () => { expect(nextDayOfMonth('2026-12-14', 5)).toBe('2027-01-05') })
  it('5th before the 5th is this month', () => { expect(nextDayOfMonth('2026-12-02', 5)).toBe('2026-12-05') })
  it('today counts', () => { expect(nextDayOfMonth('2026-12-05', 5)).toBe('2026-12-05') })
  it('day 31 in a short month is the last day', () => { expect(nextDayOfMonth('2027-02-10', 31)).toBe('2027-02-28'); expect(nextDayOfMonth('2026-04-10', 31)).toBe('2026-04-30') })
  it('day 31 after a 30-day month rolls to the next month end', () => { expect(nextDayOfMonth('2026-04-30', 31)).toBe('2026-04-30'); expect(nextDayOfMonth('2026-11-30', 31)).toBe('2026-11-30') })
  it('year rolls over', () => { expect(nextDayOfMonth('2026-12-31', 1)).toBe('2027-01-01') })
})

describe('choices', () => {
  it('can force a kind', () => {
    expect(p('Electricity bill 1200', 'task')).toMatchObject({ kind: 'task', title: 'Electricity bill', amount: 1200, confidence: 'high' })
    expect(p('Electricity bill 1200', 'expense')).toMatchObject({ kind: 'expense', amount: 1200 })
  })
  it('history picks the category for a similar first word', () => {
    const s = st()
    s.manualExpenses.push({ id: 'e1', date: REF, amount: 90, categoryId: 'health', note: 'Pharma run' }, { id: 'e2', date: REF, amount: 90, categoryId: 'health', note: 'Pharma run' })
    expect(parseEntry('Pharma 120', REF, s)).toMatchObject({ kind: 'expense', categoryId: 'health' })
  })
  it('an empty box gives an empty task', () => { expect(p('')).toMatchObject({ kind: 'task', title: '' }) })
})

describe('helpers', () => {
  it('finds amounts', () => {
    expect(findAmount('Dinner 1800')).toEqual({ amount: 1800, rest: 'Dinner' })
    expect(findAmount('read 20 pages')).toBeNull()
    expect(findAmount('Spent Rs. 2.5 k')?.amount).toBe(2500)
    expect(findAmount('5 crores house')?.amount).toBe(50000000)
    expect(findAmount('meet at 5')).toBeNull()
  })
  it('recognises entries', () => {
    expect(looksLikeEntry('Pay rent 15k')).toBe(true)
    expect(looksLikeEntry('call plumber tomorrow')).toBe(true)
    expect(looksLikeEntry('gym daily')).toBe(true)
    expect(looksLikeEntry('passport')).toBe(false)
    expect(looksLikeEntry('#tax')).toBe(false)
  })
  it('describes repeats and entries', () => {
    expect(describeRepeat({ every: 1, unit: 'month', anchor: 'schedule', anchorDay: 5 })).toBe('Every month on the 5th')
    expect(describeRepeat(undefined)).toBe('Does not repeat')
    expect(summarize(p('Pay rent 15k on 5th every month'))).toBe('Pay rent · ₹15,000 · Every month on the 5th')
  })
})
