// Plain-words entry: turns one sentence ("Pay rent 15k on 5th every month") into a bill, habit,
// expense, income, received money (Dad sent me 5000) or task. Local and rule-based. Date, time and repeat reading is shared with the
// calendar quick-add (parseQuickAdd); amount reading is shared with parseAmountText.
import { DAY_WORD, parseQuickAdd } from './calendar.js'
import { addDays, addMonths, daysInMonth, fmt, parse, type Unit } from './dates.js'
import { parseAmountText } from './inputs.js'
import { matchArea } from './areas.js'
import type { Priority, ReceivedKind, Recurrence, State } from './types.js'

export type Kind = 'bill' | 'habit' | 'expense' | 'income' | 'received' | 'task'
type Base = { confidence: 'high' | 'low'; alternatives?: Kind[] }
export type Parsed = Base & (
  | { kind: 'bill'; title: string; amount: number; dueDate: string; recurrence?: Recurrence; categoryId?: string; times?: number; goalId?: string }
  | { kind: 'habit'; name: string; time?: string; days?: number[]; durationMin?: number; target: 1; goalId?: string; areaId?: string }
  | { kind: 'expense'; amount: number; date: string; categoryId?: string; note: string }
  | { kind: 'income'; amount: number; date: string; name: string }
  /** money that came in but is not income: "Dad sent me 5000", "Refund from Amazon 1999" */
  | { kind: 'received'; amount: number; date: string; type: ReceivedKind; from?: string; note: string }
  | { kind: 'task'; title: string; dueDate?: string; dueTime?: string; recurrence?: Recurrence; priority: Priority; categoryId?: string; amount?: number; goalId?: string; steps?: string[]; areaId?: string }
)

export const KIND_LABEL: Record<Kind, string> = { bill: 'Bill', habit: 'Habit', expense: 'Expense', income: 'Income', received: 'Received money', task: 'Task' }

const BILL_WORDS = ['rent', 'emi', 'bill', 'premium', 'fees', 'fee', 'recharge', 'insurance', 'subscription', 'tuition']
const HABIT_WORDS = ['gym', 'walk', 'run', 'jog', 'yoga', 'read', 'reading', 'meditate', 'water', 'workout', 'exercise', 'study', 'practice']
const SPEND_WORDS = ['spent', 'paid', 'bought', 'gave']
const INCOME_WORDS = ['got', 'received', 'salary', 'credited', 'income']
const FAMILY_WORDS = ['dad', 'daddy', 'father', 'appa', 'amma', 'mom', 'mum', 'mummy', 'mother', 'brother', 'sister', 'anna', 'akka', 'thambi', 'thangachi', 'thangai',
  'uncle', 'aunty', 'aunt', 'mama', 'mami', 'chithi', 'chithappa', 'periyappa', 'periyamma', 'thatha', 'paati', 'grandpa', 'grandma', 'grandfather', 'grandmother',
  'son', 'daughter', 'wife', 'husband', 'family', 'parents']
const LONG_HABITS = ['gym', 'workout', 'exercise', 'yoga', 'study']
const UNIT_WORDS = new Set(['day', 'days', 'week', 'weeks', 'month', 'months', 'year', 'years', 'hour', 'hours', 'hr', 'hrs', 'min', 'mins', 'minute', 'minutes',
  'page', 'pages', 'time', 'times', 'people', 'glass', 'glasses', 'km', 'kms', 'kg', 'rounds', 'reps', 'sets', 'items', 'am', 'pm', 'cups', 'steps'])

/** First matching keyword wins, so more specific groups come first. */
const CATEGORY_WORDS: [string, string[]][] = [
  ['insurance', ['insurance', 'premium']],
  ['home', ['rent']],
  ['bills', ['electricity', 'water bill', 'gas', 'broadband', 'wifi', 'mobile', 'recharge']],
  ['transport', ['petrol', 'diesel', 'fuel', 'uber', 'ola', 'auto', 'bus', 'train']],
  ['food', ['swiggy', 'zomato', 'groceries', 'vegetables', 'milk', 'restaurant', 'dinner', 'lunch']],
  ['health', ['medicine', 'doctor', 'hospital', 'pharmacy']],
  ['education', ['school', 'tuition', 'books', 'course']],
  ['entertainment', ['movie', 'netflix']],
  ['shopping', ['clothes', 'shoes', 'amazon', 'flipkart']],
]

const dow = (d: string) => { const [y, m, dd] = parse(d); return new Date(Date.UTC(y, m - 1, dd)).getUTCDay() }
const DAY_IDX = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
const dayIndex = (w: string) => DAY_IDX.findIndex((x) => w.toLowerCase().startsWith(x))
const cap = (t: string) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t)

/** The next date on or after `ref` whose day of the month is `d` (the month's last day when it is shorter). */
export function nextDayOfMonth(ref: string, d: number): string {
  const [y, m] = parse(ref)
  const here = fmt(y, m, Math.min(d, daysInMonth(y, m)))
  return here >= ref ? here : addMonths(fmt(y, m, 1), 1, d)
}
const nextWeekday = (ref: string, w: number) => addDays(ref, (w - dow(ref) + 7) % 7)

interface Rep { every: number; unit: Unit; kind: 'daily' | 'weekdays' | 'weekend' | 'days' | 'weekly' | 'monthly' | 'yearly'; weekdays?: number[]; part?: string }

/** Clean up what is left of the sentence into a short title. */
function tidy(t: string): string {
  let s = t.replace(/\s+/g, ' ').trim()
  for (let i = 0; i < 3; i++) s = s.replace(/^(on|at|by|in|of|the|every|and|for)\s+/i, '').replace(/\s+(on|at|by|in|of|the|every|and|for|to|from)$/i, '')
  return cap(s.replace(/^[\s,.;:-]+|[\s,.;:-]+$/g, ''))
}

/** Finds the first amount in the words. Currency marks and k / lakh / crore count at once; a bare number must not be a count of something. */
export function findAmount(text: string): { amount: number; rest: string } | null {
  const s = text
    .replace(/(₹|\brs\.?|\binr\b)\s*(?=\d)/gi, '₹')
    .replace(/(\d)\s*(rupees|rupee|rs|inr)\b\.?/gi, '$1')
    .replace(/(\d)\s+(k|thousand|lakhs?|lacs?|crores?|cr)(?=\s|$)/gi, '$1$2')
  const words = s.split(/\s+/).filter(Boolean)
  const re = /^₹?\d[\d,]*(?:\.\d+)?(?:k|thousand|l|lacs?|lakhs?|cr|crores?)?$/i
  let pick = -1
  let bare = -1
  words.forEach((w, i) => {
    const t = w.replace(/[.,;:!?]+$/, '')
    if (!re.test(t)) return
    const v = parseAmountText(t)
    if (typeof v !== 'number' || v <= 0) return
    if (/^₹|[a-z]$|,/i.test(t)) { if (pick < 0) pick = i; return }
    const next = (words[i + 1] ?? '').toLowerCase().replace(/[^a-z]/g, '')
    const prev = (words[i - 1] ?? '').toLowerCase()
    const mon = /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/
    if (UNIT_WORDS.has(next) || mon.test(next) || mon.test(prev) || /^(at|room|no|number|flat|#)$/.test(prev)) return
    if (bare < 0) bare = i
  })
  const i = pick >= 0 ? pick : bare
  if (i < 0) return null
  const amount = parseAmountText(words[i].replace(/[.,;:!?]+$/, '')) as number
  return { amount, rest: words.filter((_, j) => j !== i).join(' ') }
}

const wordsOf = (t: string): string[] => t.toLowerCase().match(/[a-z]+/g) ?? []

function guessCategory(text: string, title: string, st: State): string | undefined {
  const lower = ` ${text.toLowerCase()} `
  const words = new Set(wordsOf(text))
  const have = (id: string) => st.categories.some((c) => c.id === id)
  for (const [id, keys] of CATEGORY_WORDS) {
    if (!have(id)) continue
    if (keys.some((k) => (k.includes(' ') ? lower.includes(` ${k} `) : words.has(k)))) return id
  }
  // otherwise the category most used with a similar first word
  const first = wordsOf(title)[0]
  if (!first || first.length < 3) return undefined
  const count = new Map<string, number>()
  const bump = (id: string | undefined, t: string | undefined) => {
    if (id && have(id) && wordsOf(t ?? '')[0] === first) count.set(id, (count.get(id) ?? 0) + 1)
  }
  for (const t of st.tasks) bump(t.categoryId, t.title)
  for (const e of st.manualExpenses) bump(e.categoryId, e.note)
  let best: string | undefined
  let n = 0
  for (const [id, c] of count) if (c > n) { best = id; n = c }
  return best
}

/** Reads one sentence. `as` forces a kind (used by the "Bill or task?" choice). `ref` is today, YYYY-MM-DD. */
export function parseEntry(text: string, ref: string, st: State, as?: Kind): Parsed {
  // "Title: a, b, c" is a task with steps
  const sm = text.trim().match(/^([^:]+?)\s*:\s+(.+)$/)
  if (sm) {
    const items = sm[2].replace(/[.!]+$/, '').split(',').map((x) => x.trim()).filter(Boolean)
    if (items.length >= 2) {
      const r = parseEntry(sm[1], ref, st, as)
      if (r.kind === 'task') return { ...r, steps: items }
    }
  }
  let s = ` ${text.replace(/\s+/g, ' ').trim().replace(/[.!]+$/, '')} `
  const cut = (re: RegExp): RegExpMatchArray | null => {
    const m = s.match(re)
    if (m) s = s.replace(m[0], ' ')
    return m
  }
  // "@health" sets the life area and is removed from the words
  let areaId: string | undefined
  const am = s.match(/\s@([a-z][a-z-]*)(?=\s)/i)
  if (am) {
    const a = matchArea(st.lifeAreas ?? [], am[1])
    if (a) { areaId = a.id; s = s.replace(am[0], ' ') }
  }
  const original = s

  // trailing "for <goal name>"
  let goalId: string | undefined
  const gm = s.match(/\sfor\s+(.+?)\s*$/i)
  if (gm) {
    const g = (st.goals ?? []).find((x) => x.name.trim().toLowerCase() === gm[1].trim().toLowerCase())
    if (g) { goalId = g.id; s = s.slice(0, gm.index) + ' ' }
  }
  // "for 24 months"
  let times: number | undefined
  const tm = cut(/\sfor\s+(\d+)\s*(months?|years?|yrs?)(?=\s)/i)
  if (tm) times = Number(tm[1]) * (/^y/i.test(tm[2]) ? 12 : 1)
  let priority: Priority = 'medium'
  if (cut(/\s(urgent|important|asap)[:,!]?(?=\s)/i)) priority = 'high'

  // repeats
  let rep = undefined as Rep | undefined
  let dom: number | undefined
  cut(/\s+of\s+(?:every|each)\s+month(?=\s)/i) && (rep = { every: 1, unit: 'month', kind: 'monthly' })
  const R = (r: Rep) => { rep = r }
  let m: RegExpMatchArray | null
  if ((m = cut(/\severy\s+(\d+)\s+(day|week|month|year)s?(?=\s)/i))) R({ every: Number(m[1]), unit: m[2].toLowerCase() as Unit, kind: ({ day: 'daily', week: 'weekly', month: 'monthly', year: 'yearly' } as const)[m[2].toLowerCase() as 'day'] })
  else if ((m = cut(/\severy\s+(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)(?=\s)/i))) { dom = Number(m[1]); R({ every: 1, unit: 'month', kind: 'monthly' }) }
  else if ((m = cut(/\severy\s+(morning|evening|night|afternoon)(?=\s)/i))) R({ every: 1, unit: 'day', kind: 'daily', part: m[1].toLowerCase() })
  else if (cut(/\s(?:daily|every\s*day|everyday)(?=\s)/i)) R({ every: 1, unit: 'day', kind: 'daily' })
  else if (cut(/\s(?:(?:every\s+)?weekdays?)(?=\s)/i)) R({ every: 1, unit: 'day', kind: 'weekdays', weekdays: [1, 2, 3, 4, 5] })
  else if (cut(/\s(?:(?:every\s+|on\s+)?weekends?)(?=\s)/i)) R({ every: 1, unit: 'day', kind: 'weekend', weekdays: [0, 6] })
  else if ((m = cut(new RegExp(`\\s((?:${DAY_WORD})(?:(?:\\s*,\\s*|\\s+and\\s+|\\s+)(?:${DAY_WORD}))+)(?=\\s)`, 'i')))) {
    const days = [...new Set((m[1].match(new RegExp(DAY_WORD, 'gi')) ?? []).map(dayIndex))].sort()
    R({ every: 1, unit: 'day', kind: 'days', weekdays: days })
  } else if ((m = cut(new RegExp(`\\severy\\s+(${DAY_WORD})(?=\\s)`, 'i')))) R({ every: 1, unit: 'week', kind: 'weekly', weekdays: [dayIndex(m[1])] })
  else if (cut(/\s(?:every\s+week|weekly)(?=\s)/i)) R({ every: 1, unit: 'week', kind: 'weekly' })
  else if (cut(/\s(?:every\s+month|monthly)(?=\s)/i)) R({ every: 1, unit: 'month', kind: 'monthly' })
  else if (cut(/\s(?:quarterly)(?=\s)/i)) R({ every: 3, unit: 'month', kind: 'monthly' })
  else if (cut(/\s(?:every\s+year|yearly|annually|annual)(?=\s)/i)) R({ every: 1, unit: 'year', kind: 'yearly' })

  // "on 5th", "the 20th" (not "14th March", which the calendar reader takes)
  if ((m = cut(/\s(?:on\s+)?(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)(?=\s)(?!\s+(?:of\s+)?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec))/i))) dom = Number(m[1])
  const yesterday = !!cut(/\s(yesterday)(?=\s)/i)

  const found = findAmount(s)
  const amount = found?.amount
  if (found) s = ` ${found.rest} `

  const q = parseQuickAdd(s.trim(), ref, st.categories)
  let date = q.date
  if (dom) date = nextDayOfMonth(ref, Math.min(dom, 31))
  else if (rep?.kind === 'weekly' && rep.weekdays?.length === 1) date = nextWeekday(ref, rep.weekdays[0])
  if (yesterday) date = addDays(ref, -1)
  let time = q.time
  if (rep?.part && !time) time = { morning: '07:00', afternoon: '15:00', evening: '18:00', night: '21:00' }[rep.part]
  const rest = tidy(q.title)
  if (q.priority) priority = q.priority

  const lower = wordsOf(original)
  const has = (list: string[]) => list.some((w) => lower.includes(w))
  const billWord = has(BILL_WORDS), habitWord = has(HABIT_WORDS), spend = has(SPEND_WORDS), incomeWord = has(INCOME_WORDS)
  const emi = lower.includes('emi')
  const repeats = !!rep || dom !== undefined
  const habitRep = !!rep && ['daily', 'weekdays', 'weekend', 'days', 'weekly'].includes(rep.kind)
  const futureDate = !!date && date > ref
  const categoryId = q.category ?? guessCategory(original, rest, st)

  // received money, not income: "Dad sent me 5000", "got 2000 from Amma", "refund 1999 from Amazon"
  const family = lower.find((w) => FAMILY_WORDS.includes(w))
  const recType: ReceivedKind | undefined = /\brefund/i.test(original) ? 'refund' : /\bcash\s*back/i.test(original) ? 'cashback' : /\breimburs/i.test(original) ? 'reimbursed'
    : /\bgift/i.test(original) ? 'gift' : family && (incomeWord || /\b(sent|gave|given|transferred|gpay|gpayed)\b/i.test(original)) ? 'family'
    : /\b(sent|gave|transferred)\s+me\b/i.test(original) ? 'other' : undefined
  let kind: Kind
  let confidence: 'high' | 'low' = 'high'
  let alternatives: Kind[] | undefined
  if (as) kind = as
  else if (amount !== undefined && recType && !repeats) kind = 'received'
  else if (amount !== undefined && !spend && (repeats || times) ) kind = 'bill'
  else if (amount !== undefined && !spend && billWord) { kind = 'bill'; confidence = 'low'; alternatives = ['task', 'expense'] }
  else if (!amount && habitRep && rep) kind = 'habit'
  else if (!amount && habitWord && habitRep) kind = 'habit'
  else if (amount !== undefined && spend) kind = 'expense'
  else if (amount !== undefined && incomeWord) kind = 'income'
  else if (amount !== undefined && !repeats && !futureDate && !time) {
    kind = 'expense'
    if (!categoryId) { confidence = 'low'; alternatives = ['task'] }
  } else kind = 'task'
  if (as) confidence = 'high'

  const title = rest
  const base = { confidence, ...(alternatives ? { alternatives } : {}) }
  const recurrence = (anchorDay?: number): Recurrence | undefined => {
    if (!rep) return undefined
    const r: Recurrence = { every: rep.every, unit: rep.unit, anchor: 'schedule' }
    if (rep.unit === 'day' && rep.weekdays) r.weekdays = rep.weekdays
    if ((rep.unit === 'month' || rep.unit === 'year') && anchorDay) r.anchorDay = anchorDay
    return r
  }

  switch (kind) {
    case 'bill': {
      let rec = recurrence(dom ?? (date ? Number(date.slice(8)) : undefined))
      if (!rec && (dom !== undefined || times || emi)) { rep = { every: 1, unit: 'month', kind: 'monthly' }; rec = recurrence(dom) }
      const dueDate = date ?? ref
      if (rec && (rec.unit === 'month' || rec.unit === 'year') && !rec.anchorDay) rec.anchorDay = Number(dueDate.slice(8))
      return { kind, ...base, title: title || 'Bill', amount: amount ?? 0, dueDate, ...(rec ? { recurrence: rec } : {}), ...(categoryId ? { categoryId } : {}), ...(times ? { times } : {}), ...(goalId ? { goalId } : {}) }
    }
    case 'habit': {
      const days = rep?.kind === 'weekly' && !rep.weekdays ? [dow(date ?? ref)] : rep && ['weekdays', 'weekend', 'days', 'weekly'].includes(rep.kind) ? rep.weekdays : undefined
      const durationMin = time ? q.durationMin ?? (has(LONG_HABITS) ? 60 : 30) : undefined
      return { kind, ...base, name: title || 'Habit', ...(time ? { time } : {}), ...(days ? { days } : {}), ...(durationMin ? { durationMin } : {}), target: 1, ...(goalId ? { goalId } : {}), ...(areaId ? { areaId } : {}) }
    }
    case 'expense': {
      let note = rest
      if (!/^(paid|gave)\s+to\b/i.test(note)) note = tidy(note.replace(/^(spent|paid|bought|gave|purchased)\b\s*(?:on|for|at)?\s*/i, ''))
      return { kind, ...base, amount: amount ?? 0, date: date && date <= ref ? date : ref, ...(categoryId ? { categoryId } : {}), note }
    }
    case 'income': {
      let name = tidy(rest.replace(/\b(got|received|credited|income|in my account)\b/gi, ' ').replace(/\bfrom\b/gi, ' '))
      if (!name) name = 'Income'
      return { kind, ...base, amount: amount ?? 0, date: date && date <= ref ? date : ref, name }
    }
    case 'received': {
      const type = recType ?? (family ? 'family' : 'other')
      let from: string | undefined
      const fm = rest.match(/\bfrom\s+([A-Za-z][\w.&'-]*(?:\s+[A-Z][\w.&'-]*)?)/)
      if (fm && !FAMILY_WORDS.includes(fm[1].toLowerCase()) && !/^(my|the|a)$/i.test(fm[1])) from = fm[1]
      if (family) from = family === 'dad' || family === 'mom' || family === 'mum' ? cap(family) : cap(original.match(new RegExp(`\\b${family}\\b`, 'i'))?.[0] ?? family)
      else if (!from) { const sm = rest.match(/^([A-Za-z][\w.'-]*)\s+(?:sent|gave|transferred)\b/i); if (sm) from = cap(sm[1]) }
      let note = ` ${rest} `
      if (from) note = note.replace(new RegExp(`\\s(?:from\\s+)?(?:my\\s+)?${from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i'), ' ')
      note = note.replace(/\b(sent|gave|given|transferred|got|received|credited|me|my|from|money|rs|rupees|cash\s*back|cashback|refunded|refund|reimbursed|reimbursement|gifted|gift)\b/gi, ' ')
      return { kind, ...base, amount: amount ?? 0, date: date && date <= ref ? date : ref, type, ...(from ? { from } : {}), note: tidy(note) }
    }
    default: {
      const rec = recurrence(dom ?? (date ? Number(date.slice(8)) : undefined))
      const dueDate = date ?? (rec ? ref : undefined)
      if (rec && dueDate && (rec.unit === 'month' || rec.unit === 'year') && !rec.anchorDay) rec.anchorDay = Number(dueDate.slice(8))
      return { kind: 'task', ...base, title: title || '', ...(dueDate ? { dueDate } : {}), ...(time ? { dueTime: time } : {}), ...(rec ? { recurrence: rec } : {}), priority, ...(categoryId ? { categoryId } : {}), ...(amount !== undefined ? { amount } : {}), ...(goalId ? { goalId } : {}), ...(areaId ? { areaId } : {}) }
    }
  }
}

/** Does this text look like an entry (amount, date or time word, or repeat word) rather than a search? */
export function looksLikeEntry(text: string): boolean {
  const t = ` ${text.trim().toLowerCase()} `
  if (t.trim().length < 3) return false
  if (/\s#/.test(t)) return false
  if (findAmount(t)) return true
  if (/\s(today|tonight|tomorrow|tmrw|yesterday|daily|weekly|monthly|yearly|weekdays?|weekends?|noon|midnight)\s/.test(t)) return true
  if (/\severy\s|\snext\s|\sin\s+\d+\s+(day|week)|\d\s*(am|pm)\s|\d:\d\d|\s\d{1,2}(st|nd|rd|th)\s/.test(t)) return true
  return new RegExp(`\\s(${DAY_WORD})\\s`).test(t)
}

const rupees = (n: number) => '₹' + new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(n)
const WD_NAME = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const ORD = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th'}`

/** "every month on the 5th", "every day", "Mon, Wed, Fri". */
export function describeRepeat(r: Recurrence | undefined, days?: number[]): string {
  if (!r && !days?.length) return 'Does not repeat'
  if (r?.weekdays?.length) {
    if (r.weekdays.length === 5 && !r.weekdays.includes(0) && !r.weekdays.includes(6)) return 'Weekdays'
    if (r.weekdays.length === 2 && r.weekdays.includes(0) && r.weekdays.includes(6)) return 'Weekends'
    return r.weekdays.map((d) => WD_NAME[d]).join(', ')
  }
  if (!r) return days!.length === 7 ? 'Every day' : days!.map((d) => WD_NAME[d]).join(', ')
  const one = { day: 'day', week: 'week', month: 'month', year: 'year' }[r.unit]
  const head = r.every === 1 ? `Every ${one}` : `Every ${r.every} ${one}s`
  return r.unit === 'month' && r.anchorDay ? `${head} on the ${ORD(r.anchorDay)}` : head
}

/** One line for a result row, e.g. "Pay rent · ₹15,000 · Every month on the 5th". */
export function summarize(p: Parsed): string {
  const parts: string[] = []
  if (p.kind === 'bill') parts.push(p.title, rupees(p.amount), describeRepeat(p.recurrence))
  else if (p.kind === 'habit') parts.push(p.name, p.time ?? '', describeRepeat(undefined, p.days ?? [0, 1, 2, 3, 4, 5, 6]))
  else if (p.kind === 'expense') parts.push(p.note || 'Expense', rupees(p.amount), p.date)
  else if (p.kind === 'income') parts.push(p.name, rupees(p.amount), p.date)
  else if (p.kind === 'received') parts.push(receivedName(p), rupees(p.amount), p.date)
  else parts.push(p.title, [p.dueDate, p.dueTime].filter(Boolean).join(' '), p.recurrence ? describeRepeat(p.recurrence) : '')
  return parts.filter(Boolean).join(' · ')
}

const RECEIVED_NAME: Record<ReceivedKind, string> = { gift: 'Gift', family: 'From family', refund: 'Refund', cashback: 'Cashback', reimbursed: 'Reimbursed', other: 'Received money' }
/** "From Dad", "Refund from Amazon", "Gift". */
export function receivedName(p: { type: ReceivedKind; from?: string }): string {
  if (!p.from) return RECEIVED_NAME[p.type]
  return p.type === 'family' || p.type === 'other' ? `From ${p.from}` : `${RECEIVED_NAME[p.type]} from ${p.from}`
}
