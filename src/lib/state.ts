// The empty data document and a normaliser that fills in fields added in later versions.
import type { Category, State } from './types.js'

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
    habits: [],
    focusSessions: [],
    savingsGoals: [],
    people: [],
    groups: [],
    trades: [],
    reviews: [],
    notifications: [],
    settings: { currency: 'INR', taskReminders: [0], subReminders: [7, 1], dismissedWarranty: [], onboarded: false },
  }
}

export function normalize(s: Partial<State> | null | undefined): State {
  if (!s) return emptyState()
  return { ...emptyState(), ...s, settings: { ...emptyState().settings, ...s.settings } } as State
}

