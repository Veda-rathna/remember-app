// When the first-run guide shows by itself. Pure, so it can be tested.
import type { State } from './types.js'

export const AREAS = [
  { id: 'tasks', label: 'Tasks and bills', hint: 'Rent, EMI, chores, reminders' },
  { id: 'money', label: 'Money', hint: 'Spending, salary, budgets, savings' },
  { id: 'habits', label: 'Habits', hint: 'Gym, reading, water, walks' },
  { id: 'assets', label: 'Vehicles and home', hint: 'Bike service, insurance, PUC' },
  { id: 'goals', label: 'Goals', hint: 'Ooty trip, emergency fund' },
] as const

/** Same test Home uses for its welcome card. */
export const isEmptyAccount = (s: State) => !s.tasks.length && !s.assets.length && !s.subscriptions.length && !s.incomes.length

/**
 * Show the guide after sign-up: not finished, and either the account is still empty,
 * or the person is part-way through (loading sample data or adding a first thing fills the account).
 * People who already have data and never started it do not see it.
 */
export function shouldShowGuide(s: State): boolean {
  const g = s.settings
  if (g.guideDone === true) return false
  if ((g.guideStep ?? 0) >= 1) return true
  return isEmptyAccount(s) && !g.onboarded
}

/** Order Home shelves lightly: areas the person picked come first. */
export const areaPicked = (s: State, id: string) => !!s.settings.areas?.includes(id)
