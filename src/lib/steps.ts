// Steps inside a task: small pure helpers.
import { completeTask, uid } from './engine.js'
import type { Task, TaskStep } from './types.js'

export function addStep(t: Task, title: string): Task {
  const name = title.trim()
  if (!name) return t
  const step: TaskStep = { id: uid(), title: name, done: false }
  return { ...t, steps: [...(t.steps ?? []), step] }
}

/** Tick or untick a step. With doneWithSteps, ticking the last one completes an active task. */
export function toggleStep(t: Task, id: string, doneDate?: string): Task {
  if (!t.steps?.some((s) => s.id === id)) return t
  const next: Task = { ...t, steps: t.steps.map((s) => (s.id === id ? { ...s, done: !s.done } : s)) }
  const { done, total } = stepProgress(next)
  if (next.doneWithSteps && t.status === 'active' && total > 0 && done === total) return completeTask(next, doneDate)
  return next
}

/** Move a step one place up (-1) or down (+1). */
export function moveStep(t: Task, id: string, dir: -1 | 1): Task {
  const steps = [...(t.steps ?? [])]
  const i = steps.findIndex((s) => s.id === id)
  const j = i + dir
  if (i < 0 || j < 0 || j >= steps.length) return t
  ;[steps[i], steps[j]] = [steps[j], steps[i]]
  return { ...t, steps }
}

export function stepProgress(t: Task): { done: number; total: number } {
  const steps = t.steps ?? []
  return { done: steps.filter((s) => s.done).length, total: steps.length }
}
