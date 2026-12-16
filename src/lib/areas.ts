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

/** Removes an area and clears areaId on everything that used it. Mutates and returns st (use inside update()). */
export function deleteArea(st: State, id: string): State {
  st.lifeAreas = st.lifeAreas.filter((a) => a.id !== id)
  const clear = (list?: { areaId?: string }[]) => { for (const x of list ?? []) if (x.areaId === id) delete x.areaId }
  clear(st.tasks); clear(st.habits); clear(st.goals); clear(st.plans); clear(st.focusSessions); clear(st.templates)
  return st
}

/** "@health" -> the area whose id equals the word or whose id or name starts with it. */
export function matchArea(areas: LifeArea[], word: string): LifeArea | undefined {
  const w = word.toLowerCase()
  return areas.find((a) => a.id.toLowerCase() === w) ?? areas.find((a) => a.id.toLowerCase().startsWith(w) || a.name.toLowerCase().startsWith(w))
}
