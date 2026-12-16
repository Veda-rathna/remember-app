// T2: the inbox and the task list tabs. Pure helpers, no UI.
import type { Task } from './types.js'

export type TaskTab = 'inbox' | 'active' | 'waiting' | 'someday' | 'done' | 'archived' | 'plans'
export const TASK_TABS: TaskTab[] = ['inbox', 'active', 'waiting', 'someday', 'done', 'archived', 'plans']

const live = (t: Task) => t.status === 'active'

/** Tasks shown on a tab. The Active tab leaves out anything in the inbox, waiting or someday. */
export function listFor(tab: TaskTab, tasks: Task[]): Task[] {
  switch (tab) {
    case 'inbox': return tasks.filter((t) => live(t) && !!t.inbox)
    case 'waiting': return tasks.filter((t) => live(t) && !!t.waiting)
    case 'someday': return tasks.filter((t) => live(t) && !!t.someday)
    case 'active': return tasks.filter((t) => live(t) && !t.inbox && !t.waiting && !t.someday)
    case 'done': return tasks.filter((t) => t.status === 'done')
    case 'archived': return tasks.filter((t) => t.status === 'archived')
    default: return []
  }
}

export const inboxCount = (tasks: Task[]) => listFor('inbox', tasks).length
export const waitingCount = (tasks: Task[]) => listFor('waiting', tasks).length

/** A date was chosen: the task leaves the inbox. */
export function sortToDate(t: Task, date: string): Task {
  const { inbox: _i, ...rest } = t
  return { ...rest, dueDate: date }
}
/** Setting an area keeps the task in the inbox. */
export const setArea = (t: Task, areaId?: string): Task => ({ ...t, areaId })
/** Move to Someday and out of the inbox. */
export function sortToSomeday(t: Task): Task {
  const { inbox: _i, ...rest } = t
  return { ...rest, someday: true }
}
/** "Done sorting": leave the inbox as it is (no date added). */
export function doneSorting(t: Task): Task {
  const { inbox: _i, ...rest } = t
  return rest
}
/** Bring a Someday task back to the active list. */
/** Undated tasks go back to the Inbox so they get a date; dated ones go back to Active. */
export function bringBack(t: Task): Task {
  const { someday: _s, ...rest } = t
  return !rest.dueDate && !rest.recurrence ? { ...rest, inbox: true } : rest
}
/** A task captured with no date at all (and not repeating) lands in the inbox. */
export const isUndatedCapture = (t: { dueDate?: string; recurrence?: unknown }) => !t.dueDate && !t.recurrence

/** "Waiting for Ravi since 3 Dec, follow up 10 Dec". `fmt` formats a date. */
export function waitingLine(w: NonNullable<Task['waiting']>, fmt: (d: string) => string): string {
  return `Waiting for ${w.who || 'someone'} since ${fmt(w.since)}${w.followUp ? `, follow up ${fmt(w.followUp)}` : ''}`
}
