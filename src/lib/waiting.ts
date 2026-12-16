// T3: follow-up reminders for tasks that are waiting on someone.
import { addDays, diffDays, nice, today } from './dates.js'
import type { Item } from './engine.js'
import type { State, Task, Waiting } from './types.js'

/** Default follow-up: 3 days from today. */
export const defaultFollowUp = (ref = today()) => addDays(ref, 3)

/** Waiting record for a task that just started waiting. */
export const startWaiting = (who: string, followUp?: string, ref = today()): Waiting => ({ who: who.trim(), since: ref, followUp })

/** One follow-up item for each active waiting task whose follow-up date is within 7 days (or past). */
export function waitingItems(st: Pick<State, 'tasks'>, ref = today()): Item[] {
  const out: Item[] = []
  for (const t of st.tasks as Task[]) {
    const w = t.waiting
    if (t.status !== 'active' || !w?.followUp) continue
    const n = diffDays(ref, w.followUp)
    if (n > 7) continue
    out.push({
      key: `waiting:${t.id}`, kind: 'task', id: t.id, title: `Follow up: ${t.title}`,
      detail: `Waiting for ${w.who || 'someone'} since ${nice(w.since)}`,
      date: w.followUp, status: n < 0 ? 'overdue' : n === 0 ? 'due' : 'soon',
    })
  }
  return out
}
