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
  ]
  s.subscriptions = [
    { id: uid(), name: 'Mobile postpaid', amount: 399, cycleEvery: 1, cycleUnit: 'month', nextRenewal: addDays(t, 5), status: 'active', categoryId: 'bills', reminders: [3, 1], payments: [{ id: uid(), date: addMonths(addDays(t, 5), -1), amount: 399 }], createdAt: t },
    { id: uid(), name: 'Music streaming', amount: 119, cycleEvery: 1, cycleUnit: 'month', nextRenewal: addDays(t, 2), trialEnds: addDays(t, 2), status: 'trial', categoryId: 'entertainment', reminders: [3, 1], payments: [], createdAt: t },
    { id: uid(), name: 'Cloud storage 100 GB', amount: 1300, cycleEvery: 1, cycleUnit: 'year', nextRenewal: addMonths(t, 4), status: 'active', categoryId: 'other', reminders: [7, 1], payments: [], createdAt: t },
  ]
  return s
}
