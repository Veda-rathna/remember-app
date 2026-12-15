// Global search across everything. "#tag" narrows to tasks with that tag.
import { nice } from './dates.js'
import type { State } from './types.js'

export type HitKind = 'task' | 'asset' | 'subscription' | 'income' | 'expense' | 'plan' | 'habit' | 'goal'
export interface Hit { kind: HitKind; id: string; title: string; sub: string; tab: 'tasks' | 'assets' | 'money' | 'track'; focus: string; score: number }

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')

export function normTag(s: string) {
  return norm(s).replace(/^#+/, '').replace(/[^a-z0-9஀-௿_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30)
}

/** Every tag in use with its count, most used first. */
export function allTags(st: State): { tag: string; count: number }[] {
  const m = new Map<string, number>()
  for (const t of st.tasks) for (const g of t.tags ?? []) m.set(g, (m.get(g) ?? 0) + 1)
  return [...m].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag))
}

export function searchAll(st: State, query: string, limit = 40): Hit[] {
  const words = norm(query).split(/\s+/).filter(Boolean)
  const tags = words.filter((w) => w.startsWith('#') && w.length > 1).map(normTag)
  const terms = words.filter((w) => !w.startsWith('#'))
  if (!terms.length && !tags.length) return []
  const hits: Hit[] = []
  const score = (title: string, rest: string) => {
    const T = norm(title), R = norm(rest)
    let n = 0
    for (const w of terms) {
      const e = w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      if (new RegExp(`\\b${e}\\b`).test(T)) n += 7
      else if (T.startsWith(w)) n += 6
      else if (new RegExp(`\\b${e}`).test(T)) n += 4
      else if (T.includes(w)) n += 3
      else if (R.includes(w)) n += 1
      else return 0
    }
    return n || 1
  }
  const add = (h: Omit<Hit, 'score'>, rest: string, tagList?: string[]) => {
    if (tags.length && !(tagList && tags.every((t) => tagList.includes(t)))) return
    const s = score(h.title, rest)
    if (s) hits.push({ ...h, score: s + (tags.length ? 2 : 0) })
  }
  const cat = new Map(st.categories.map((c) => [c.id, c.name]))
  for (const t of st.tasks) {
    const sub = [t.status === 'active' ? (t.dueDate ? `Due ${nice(t.dueDate)}` : 'No date') : t.status === 'done' ? 'Done' : 'Archived',
      t.categoryId && cat.get(t.categoryId), ...(t.tags ?? []).map((g) => `#${g}`)].filter(Boolean).join(' · ')
    add({ kind: 'task', id: t.id, title: t.title, sub, tab: 'tasks', focus: t.id },
      [t.notes, cat.get(t.categoryId ?? ''), ...(t.tags ?? []), ...(t.attachments ?? []).map((a) => a.name)].join(' '), t.tags ?? [])
  }
  if (tags.length) return hits.sort((a, b) => b.score - a.score).slice(0, limit)
  for (const a of st.assets) add({ kind: 'asset', id: a.id, title: a.name, sub: [a.make, a.model, a.identifier].filter(Boolean).join(' ') || 'Asset', tab: 'assets', focus: a.id }, [a.make, a.model, a.identifier, a.notes].join(' '))
  for (const s of st.subscriptions) add({ kind: 'subscription', id: s.id, title: s.name, sub: `Subscription · ${s.status}`, tab: 'money', focus: s.id }, [s.notes, s.paymentLabel].join(' '))
  for (const i of st.incomes) add({ kind: 'income', id: i.id, title: i.name, sub: 'Income', tab: 'money', focus: i.id }, i.notes ?? '')
  for (const e of st.manualExpenses) add({ kind: 'expense', id: e.id, title: e.note || 'Expense', sub: `Expense · ${nice(e.date, true)} · ${fmtAmount(e.amount, st.settings.currency)}`, tab: 'money', focus: e.id }, cat.get(e.categoryId ?? '') ?? '')
  for (const p of st.plans) add({ kind: 'plan', id: p.id, title: p.name, sub: 'Plan', tab: 'tasks', focus: 'plans' }, '')
  for (const h of st.habits ?? []) add({ kind: 'habit', id: h.id, title: h.name, sub: 'Habit', tab: 'track', focus: h.id }, '')
  for (const g of st.savingsGoals ?? []) add({ kind: 'goal', id: g.id, title: g.name, sub: 'Savings goal', tab: 'money', focus: g.id }, '')
  return hits.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title)).slice(0, limit)
}

function fmtAmount(n: number, currency = 'INR') {
  try { return new Intl.NumberFormat('en-IN', { style: 'currency', currency, maximumFractionDigits: n % 1 ? 2 : 0 }).format(n) } catch { return String(n) }
}
