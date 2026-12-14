import { useCallback, useEffect, useState } from 'react'
import { addDays, addMonths, today } from './dates'
import { uid } from './engine'
import type { Category, MeterUnit, State } from './types'
import type { Unit } from './dates'

const KEY = 'remember.v1'

export const DEFAULT_CATEGORIES: Category[] = [
  { id: 'vehicle', name: 'Vehicle', color: '#1f77b4' },
  { id: 'home', name: 'Home', color: '#2ca02c' },
  { id: 'bills', name: 'Bills', color: '#d62728' },
  { id: 'health', name: 'Health', color: '#e377c2' },
  { id: 'insurance', name: 'Insurance', color: '#9467bd' },
  { id: 'entertainment', name: 'Entertainment', color: '#ff7f0e' },
  { id: 'education', name: 'Education', color: '#17becf' },
  { id: 'food', name: 'Food & groceries', color: '#8c564b' },
  { id: 'transport', name: 'Fuel & transport', color: '#bcbd22' },
  { id: 'shopping', name: 'Shopping', color: '#f2a0c0' },
  { id: 'other', name: 'Other', color: '#7f7f7f' },
]

export function emptyState(): State {
  return {
    version: 1,
    categories: DEFAULT_CATEGORIES,
    tasks: [],
    assets: [],
    schedules: [],
    subscriptions: [],
    incomes: [],
    manualExpenses: [],
    budgets: [],
    plans: [],
    notifications: [],
    settings: { currency: 'INR', taskReminders: [0], subReminders: [7, 1], dismissedWarranty: [], onboarded: false },
  }
}

export function load(): State {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return emptyState()
    const s = JSON.parse(raw) as State
    return { ...emptyState(), ...s, settings: { ...emptyState().settings, ...s.settings } }
  } catch {
    return emptyState()
  }
}

export function useStore() {
  const [state, setState] = useState<State>(load)
  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(state))
  }, [state])
  const update = useCallback((fn: (draft: State) => void) => {
    setState((prev) => {
      const next = structuredClone(prev)
      fn(next)
      return next
    })
  }, [])
  const replace = useCallback((s: State) => setState(s), [])
  return { state, update, replace }
}

export function validateImport(data: unknown): State {
  const s = data as State
  if (!s || typeof s !== 'object' || !Array.isArray(s.tasks) || !Array.isArray(s.assets) || !Array.isArray(s.subscriptions))
    throw new Error('This file is not a Remember backup.')
  return { ...emptyState(), ...s, settings: { ...emptyState().settings, ...s.settings } }
}

/* ---------- Maintenance templates ---------- */

export interface TemplateItem {
  title: string
  timeEvery?: number
  timeUnit?: Unit
  meterEvery?: number
}
export interface Template {
  id: string
  label: string
  assetType: 'vehicle' | 'appliance' | 'machine'
  meterUnit?: MeterUnit
  items: TemplateItem[]
}

export const TEMPLATES: Template[] = [
  {
    id: 'two-wheeler', label: 'Two-wheeler', assetType: 'vehicle', meterUnit: 'km',
    items: [
      { title: 'Engine oil change', meterEvery: 3000, timeEvery: 6, timeUnit: 'month' },
      { title: 'General service', meterEvery: 3000, timeEvery: 4, timeUnit: 'month' },
      { title: 'Air filter clean / replace', meterEvery: 6000, timeEvery: 12, timeUnit: 'month' },
      { title: 'Chain clean and lube', meterEvery: 600 },
    ],
  },
  {
    id: 'car', label: 'Car', assetType: 'vehicle', meterUnit: 'km',
    items: [
      { title: 'Periodic service (oil + filter)', meterEvery: 10000, timeEvery: 12, timeUnit: 'month' },
      { title: 'Tyre rotation', meterEvery: 10000 },
      { title: 'AC service', timeEvery: 12, timeUnit: 'month' },
      { title: 'Wheel alignment', meterEvery: 5000, timeEvery: 6, timeUnit: 'month' },
    ],
  },
  { id: 'ro', label: 'RO water purifier', assetType: 'appliance', items: [{ title: 'Filter change', timeEvery: 6, timeUnit: 'month' }, { title: 'Membrane check', timeEvery: 12, timeUnit: 'month' }] },
  { id: 'ac', label: 'Air conditioner', assetType: 'appliance', items: [{ title: 'Filter clean', timeEvery: 1, timeUnit: 'month' }, { title: 'AC service', timeEvery: 6, timeUnit: 'month' }] },
  { id: 'inverter', label: 'Inverter battery', assetType: 'appliance', items: [{ title: 'Distilled water top-up', timeEvery: 2, timeUnit: 'month' }] },
  { id: 'generator', label: 'Generator', assetType: 'machine', meterUnit: 'hours', items: [{ title: 'Engine oil change', meterEvery: 250, timeEvery: 6, timeUnit: 'month' }, { title: 'Air filter', meterEvery: 500 }] },
]

/* ---------- Sample data for a quick tour ---------- */

export function sampleState(): State {
  const t = today()
  const s = emptyState()
  s.settings.onboarded = true
  const bike = uid()
  const ro = uid()
  s.assets = [
    {
      id: bike, name: 'Splendor bike', type: 'vehicle', categoryId: 'vehicle', make: 'Hero', model: 'Splendor Plus',
      identifier: 'TN 38 AB 1234', purchaseDate: addMonths(t, -30), meterUnit: 'km', createdAt: t,
      readings: [
        { id: uid(), date: addDays(t, -70), value: 12000 },
        { id: uid(), date: addDays(t, -30), value: 13800 },
        { id: uid(), date: addDays(t, -2), value: 14820 },
      ],
    },
    {
      id: ro, name: 'Kitchen RO purifier', type: 'appliance', categoryId: 'home', make: 'Kent', purchaseDate: addMonths(t, -11),
      warrantyUntil: addDays(t, 20), readings: [], createdAt: t,
    },
  ]
  s.schedules = [
    { id: uid(), assetId: bike, title: 'Engine oil change', meterEvery: 3000, timeEvery: 6, timeUnit: 'month', baselineDate: addDays(t, -70), baselineReading: 12000, reminderDays: 7, reminderUnits: 300,
      records: [{ id: uid(), date: addDays(t, -70), reading: 12000, cost: 650, provider: 'Sri Murugan Motors' }] },
    { id: uid(), assetId: bike, title: 'Chain clean and lube', meterEvery: 600, baselineDate: addDays(t, -30), baselineReading: 13800, reminderDays: 7, reminderUnits: 100, records: [] },
    { id: uid(), assetId: ro, title: 'Filter change', timeEvery: 6, timeUnit: 'month', baselineDate: addMonths(addDays(t, 4), -6), reminderDays: 7, records: [] },
  ]
  s.tasks = [
    { id: uid(), title: 'Pay electricity bill', categoryId: 'bills', priority: 'high', status: 'active', dueDate: addDays(t, -1), recurrence: { every: 2, unit: 'month', anchor: 'schedule' }, reminders: [3, 0], history: [], createdAt: t },
    { id: uid(), title: 'Renew vehicle insurance', categoryId: 'insurance', priority: 'urgent', status: 'active', dueDate: addDays(t, 12), assetId: bike, recurrence: { every: 1, unit: 'year', anchor: 'schedule' }, reminders: [30, 7, 1], history: [], createdAt: t },
    { id: uid(), title: 'Water the plants', categoryId: 'home', priority: 'low', status: 'active', dueDate: t, recurrence: { every: 3, unit: 'day', anchor: 'completion' }, reminders: [0], history: [], createdAt: t },
    { id: uid(), title: 'Call plumber about kitchen tap', categoryId: 'home', priority: 'medium', status: 'active', dueDate: addDays(t, 2), reminders: [0], history: [], createdAt: t },
    // timed blocks so the calendar has a realistic week
    { id: uid(), title: 'Morning walk', categoryId: 'health', priority: 'low', status: 'active', dueDate: t, dueTime: '06:30', durationMin: 45, recurrence: { every: 1, unit: 'day', anchor: 'schedule' }, reminders: [0], history: [], createdAt: t },
    { id: uid(), title: 'Site visit: Ramesh house', categoryId: 'home', priority: 'high', status: 'active', dueDate: t, dueTime: '10:00', durationMin: 120, reminders: [0], history: [], createdAt: t },
    { id: uid(), title: 'Team stand-up', categoryId: 'other', priority: 'medium', status: 'active', dueDate: addDays(t, 1), dueTime: '09:30', durationMin: 30, recurrence: { every: 1, unit: 'day', anchor: 'schedule', weekdays: [1, 2, 3, 4, 5] }, reminders: [0], history: [], createdAt: t },
    { id: uid(), title: 'Supplier call: cement order', categoryId: 'bills', priority: 'medium', status: 'active', dueDate: addDays(t, 1), dueTime: '11:00', durationMin: 45, reminders: [0], history: [], createdAt: t },
    { id: uid(), title: 'Lunch with family', categoryId: 'food', priority: 'low', status: 'active', dueDate: addDays(t, 2), dueTime: '13:00', durationMin: 60, reminders: [0], history: [], createdAt: t },
    { id: uid(), title: 'Doctor appointment', categoryId: 'health', priority: 'high', status: 'active', dueDate: addDays(t, 3), dueTime: '16:30', durationMin: 45, reminders: [1, 0], history: [], createdAt: t },
    { id: uid(), title: 'Kids tuition pickup', categoryId: 'education', priority: 'medium', status: 'active', dueDate: t, dueTime: '17:30', durationMin: 30, recurrence: { every: 1, unit: 'day', anchor: 'schedule', weekdays: [1, 2, 3, 4, 5] }, reminders: [0], history: [], createdAt: t },
    { id: uid(), title: 'Gym', categoryId: 'health', priority: 'medium', status: 'active', dueDate: addDays(t, 1), dueTime: '18:30', durationMin: 60, recurrence: { every: 2, unit: 'day', anchor: 'schedule' }, reminders: [0], history: [], createdAt: t },
    { id: uid(), title: 'Plan next week', categoryId: 'other', priority: 'medium', status: 'active', dueDate: addDays(t, 5), dueTime: '20:00', durationMin: 30, recurrence: { every: 1, unit: 'week', anchor: 'schedule' }, reminders: [0], history: [], createdAt: t },
    { id: uid(), title: 'Review site estimates', categoryId: 'other', priority: 'medium', status: 'active', dueDate: t, dueTime: '15:00', durationMin: 90, reminders: [0], history: [], createdAt: t },
    { id: uid(), title: 'Buy tiles for bathroom', categoryId: 'shopping', priority: 'medium', status: 'active', reminders: [0], history: [], createdAt: t },
    { id: uid(), title: 'Renew trade licence', categoryId: 'bills', priority: 'high', status: 'active', reminders: [0], history: [], createdAt: t },
  ]
  s.subscriptions = [
    { id: uid(), name: 'Mobile postpaid', amount: 399, cycleEvery: 1, cycleUnit: 'month', nextRenewal: addDays(t, 5), status: 'active', categoryId: 'bills', reminders: [3, 1], payments: [{ id: uid(), date: addMonths(addDays(t, 5), -1), amount: 399 }], createdAt: t },
    { id: uid(), name: 'Music streaming', amount: 119, cycleEvery: 1, cycleUnit: 'month', nextRenewal: addDays(t, 2), trialEnds: addDays(t, 2), status: 'trial', categoryId: 'entertainment', reminders: [3, 1], payments: [], createdAt: t },
    { id: uid(), name: 'Cloud storage 100 GB', amount: 1300, cycleEvery: 1, cycleUnit: 'year', nextRenewal: addMonths(t, 4), status: 'active', categoryId: 'other', reminders: [7, 1], payments: [], createdAt: t },
  ]
  const first = t.slice(0, 8) + '01'
  s.incomes = [
    { id: uid(), name: 'Salary', type: 'salary', amount: 65000, every: 1, unit: 'month', nextDate: addMonths(first, 1), anchorDay: 1, active: true, createdAt: t,
      receipts: [0, 1, 2, 3].map((k) => ({ id: uid(), date: addMonths(first, -k), amount: 65000 })) },
    { id: uid(), name: 'House rent received', type: 'rent', amount: 9000, every: 1, unit: 'month', nextDate: addMonths(first, 1) .slice(0, 8) + '05', anchorDay: 5, active: true, createdAt: t,
      receipts: [0, 1, 2].map((k) => ({ id: uid(), date: addMonths(first.slice(0, 8) + '05', -k), amount: 9000 })).filter((r) => r.date <= t) },
  ]
  const exp: [number, number, string, string][] = [
    [0, 2400, 'food', 'Monthly groceries'], [-2, 850, 'transport', 'Petrol'], [-3, 640, 'food', 'Vegetables and milk'], [-5, 1999, 'shopping', 'Shoes'],
    [-6, 1840, 'bills', 'Electricity bill'], [-8, 450, 'entertainment', 'Movie'], [-31, 5200, 'food', 'Groceries'], [-33, 900, 'transport', 'Petrol'],
    [-40, 3200, 'shopping', 'Clothes'], [-45, 1200, 'health', 'Medicines'], [-62, 4800, 'food', 'Groceries'], [-70, 2500, 'education', 'School books'],
  ]
  s.manualExpenses = exp.map(([d, amount, categoryId, note]) => ({ id: uid(), date: addDays(t, d), amount, categoryId, note }))
  s.budgets = [
    { id: uid(), name: 'Monthly spending', amount: 40000, period: 'month', createdAt: t },
    { id: uid(), name: 'Food & groceries', categoryId: 'food', amount: 3500, period: 'month', createdAt: t },
    { id: uid(), name: 'Fuel', categoryId: 'transport', amount: 1500, period: 'week', createdAt: t },
    { id: uid(), name: 'Shopping this quarter', categoryId: 'shopping', amount: 8000, period: 'quarter', createdAt: t },
  ]
  return s
}
