// The empty data document and a normaliser that fills in fields added in later versions.
import { DEFAULT_AREAS, mapCategoriesToAreas } from './areas.js'
import type { Category, Renewal, State } from './types.js'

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
    received: [],
    budgets: [],
    plans: [],
    habits: [],
    focusSessions: [],
    savingsGoals: [],
    people: [],
    groups: [],
    trades: [],
    reviews: [],
    notifications: [],
    renewals: [],
    accounts: [],
    netWorthSnaps: [],
    goals: [],
    lifeAreas: DEFAULT_AREAS.map((a) => ({ ...a })),
    templates: [],
    settings: { currency: 'INR', taskReminders: [0], subReminders: [7, 1], dismissedWarranty: [], onboarded: false },
  }
}

const LISTS = ['categories', 'tasks', 'assets', 'schedules', 'subscriptions', 'incomes', 'manualExpenses', 'received', 'budgets', 'plans', 'habits', 'focusSessions', 'savingsGoals', 'people', 'groups', 'trades', 'reviews', 'notifications', 'renewals', 'accounts', 'netWorthSnaps', 'goals', 'lifeAreas', 'templates'] as const

export function normalize(s: Partial<State> | null | undefined): State {
  if (!s) return emptyState()
  const base = emptyState()
  const out = { ...base, ...s, settings: { ...base.settings, ...s.settings } } as State
  const o = out as unknown as Record<string, unknown>
  const b = base as unknown as Record<string, unknown>
  for (const k of LISTS) if (!Array.isArray(o[k])) o[k] = b[k]
  if (!Array.isArray(out.settings.dismissedWarranty)) out.settings.dismissedWarranty = []
  // warranties become renewals (once; the asset keeps its date)
  const have = new Set(out.renewals.map((r) => r.id))
  const added: Renewal[] = []
  for (const a of out.assets) {
    const id = `warranty-${a.id}`
    if (!a.warrantyUntil || have.has(id)) continue
    added.push({
      id, title: `${a.name} warranty`, kind: 'warranty', assetId: a.id, expires: a.warrantyUntil, reminders: [30, 7, 1], history: [],
      ...(out.settings.dismissedWarranty.includes(a.id) ? { notRenewing: true } : {}), createdAt: a.purchaseDate ?? a.warrantyUntil,
    })
  }
  if (added.length) out.renewals = [...out.renewals, ...added]
  if (!out.lifeAreas.length && !out.settings.areasMapped) out.lifeAreas = DEFAULT_AREAS.map((a) => ({ ...a }))
  mapCategoriesToAreas(out)
  return out
}
