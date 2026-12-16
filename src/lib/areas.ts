// L1: life areas. Separate from money categories: a category says what money is for,
// an area says which part of life a task, habit, goal or plan belongs to.
import type { LifeArea, State } from './types.js'

export const DEFAULT_AREAS: LifeArea[] = [
  { id: 'career', name: 'Career', color: '#4f8cff' },
  { id: 'education', name: 'Education', color: '#17becf' },
  { id: 'growth', name: 'Personal growth', color: '#a78bfa' },
  { id: 'home', name: 'Home', color: '#2ca02c' },
  { id: 'health', name: 'Health and fitness', color: '#e377c2' },
  { id: 'money', name: 'Money admin', color: '#f2b134' },
  { id: 'hobbies', name: 'Hobbies', color: '#ff7f0e' },
  { id: 'travel', name: 'Travel', color: '#22c3a6' },
  { id: 'projects', name: 'Personal projects', color: '#c0c4cc' },
]

/** Old money/asset category -> area, used once when areas first appear. */
export const CATEGORY_TO_AREA: Record<string, string> = {
  home: 'home', health: 'health', education: 'education', bills: 'money', insurance: 'money', vehicle: 'home',
}

/** Give existing tasks and focus sessions an area from their category, once. Replaces the lists on st (no shared objects are changed). */
export function mapCategoriesToAreas(st: State): State {
  if (st.settings.areasMapped) return st
  const pick = (c?: string) => (c ? CATEGORY_TO_AREA[c] : undefined)
  st.tasks = st.tasks.map((t) => { const a = !t.areaId && pick(t.categoryId); return a ? { ...t, areaId: a } : t })
  st.focusSessions = st.focusSessions.map((f) => { const a = !f.areaId && pick(f.categoryId); return a ? { ...f, areaId: a } : f })
  st.settings = { ...st.settings, areasMapped: true }
  return st
}

export const visibleAreas = (st: State) => st.lifeAreas.filter((a) => !a.hidden)
export const areaById = (st: State, id?: string) => (id ? st.lifeAreas.find((a) => a.id === id) : undefined)
