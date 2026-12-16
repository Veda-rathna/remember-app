// T6: task and checklist templates. Pure helpers.
import { today } from './dates.js'
import { uid } from './engine.js'
import type { State, Task, TaskTemplate } from './types.js'

export function fromTask(t: Task, name: string): TaskTemplate {
  const tpl: TaskTemplate = {
    id: uid(),
    name: name.trim() || t.title.trim(),
    title: t.title.trim(),
    steps: (t.steps ?? []).map((s) => s.title),
    priority: t.priority,
    createdAt: today(),
  }
  if (t.notes) tpl.notes = t.notes
  if (t.areaId) tpl.areaId = t.areaId
  if (t.categoryId) tpl.categoryId = t.categoryId
  if (t.tags?.length) tpl.tags = [...t.tags]
  if (t.durationMin) tpl.durationMin = t.durationMin
  return tpl
}

export function toTask(tpl: TaskTemplate, opts: { dueDate?: string; reminders?: number[] } = {}): Task {
  const t: Task = {
    id: uid(),
    title: tpl.title,
    priority: tpl.priority,
    status: 'active',
    reminders: opts.reminders ?? [0],
    history: [],
    createdAt: today(),
    steps: tpl.steps.map((title) => ({ id: uid(), title, done: false })),
  }
  if (opts.dueDate) t.dueDate = opts.dueDate
  if (tpl.notes) t.notes = tpl.notes
  if (tpl.areaId) t.areaId = tpl.areaId
  if (tpl.categoryId) t.categoryId = tpl.categoryId
  if (tpl.tags?.length) t.tags = [...tpl.tags]
  if (tpl.durationMin) t.durationMin = tpl.durationMin
  return t
}

const starter = (id: string, name: string, title: string, steps: string[]): TaskTemplate => ({
  id: `starter-${id}`, name, title, steps, priority: 'medium', createdAt: '2026-01-01', starter: true,
})

export const STARTER_TEMPLATES: TaskTemplate[] = [
  starter('month-end-bills', 'Month-end bills', 'Pay month-end bills', ['Pay rent', 'Pay electricity bill', 'Pay phone bill', 'Pay credit card bill', 'Pay EMI']),
  starter('trip-packing', 'Trip packing', 'Pack for the trip', ['Clothes', 'Phone charger', 'ID cards', 'Tickets', 'Medicines', 'Cash']),
  starter('car-service', 'Car service', 'Get the car serviced', ['Book a service slot', 'Check insurance', 'Note the odometer reading', 'Collect the bill']),
  starter('site-visit', 'Site visit', 'Visit the site', ['Check the drawings', 'Measure the site', 'Take photos', 'Note any issues', 'Update the client']),
  starter('new-month-money', 'New month money check', 'Check money for the new month', ['Update account balances', 'Check budgets', 'Pay credit card', 'Move savings']),
]

/** User templates, then the starters the user has not deleted. */
export function allTemplates(st: Pick<State, 'templates' | 'settings'>): TaskTemplate[] {
  const hidden = new Set(st.settings.hiddenStarters ?? [])
  return [...(st.templates ?? []), ...STARTER_TEMPLATES.filter((s) => !hidden.has(s.id))]
}
