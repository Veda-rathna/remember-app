// Which push notifications are due for one user right now: timed task starts, the morning
// brief, day reminders (the same rules as in the app) and the optional evening nudge.
import { buildEvents } from '../../src/lib/calendar.js'
import { briefText, dailyBrief } from '../../src/lib/brief.js'
import { insights, periodRange } from '../../src/lib/insights.js'
import { generateNotifications } from '../../src/lib/engine.js'
import { niceTime, toMin } from '../../src/lib/schedule.js'
import { normalize } from '../../src/lib/state.js'
import type { State } from '../../src/lib/types.js'
import type { PushPayload } from './push.js'

export interface Due extends PushPayload { key: string; silent?: boolean }

/** Local date and minutes since midnight in a time zone. */
export function localNow(now: Date, tz: string): { date: string; min: number } {
  let parts: Intl.DateTimeFormatPart[]
  try {
    parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now)
  } catch {
    return localNow(now, 'Asia/Kolkata')
  }
  const g = (t: string) => parts.find((p) => p.type === t)?.value ?? '00'
  return { date: `${g('year')}-${g('month')}-${g('day')}`, min: Number(g('hour')) * 60 + Number(g('minute')) }
}

/** Pure rule: send the month review on the 1st, from the brief time (09:00 without one), until 4 hours later. */
export function monthReportDue(s: { monthReport?: boolean; briefMorning?: string }, localDate: string, localMin: number, alreadySent: boolean): boolean {
  if (s.monthReport === false || alreadySent || localDate.slice(8, 10) !== '01') return false
  const at = s.briefMorning ? toMin(s.briefMorning) : 9 * 60
  return localMin >= at && localMin < at + 240
}

export function duePushes(raw: Partial<State>, now: Date, sent: Set<string>): Due[] {
  const st = normalize(raw)
  const s = st.settings
  const { date: ref, min } = localNow(now, s.timezone || 'Asia/Kolkata')
  const out: Due[] = []
  const add = (d: Due) => { if (!sent.has(d.key)) out.push(d) }

  // 1. timed tasks and habits: shortly before they start
  const lead = s.leadMin ?? 15
  for (const e of buildEvents(st, ref, ref, ref)) {
    if ((e.kind !== 'task' && e.kind !== 'habit') || e.start === undefined || e.done) continue
    if (min >= e.start - lead && min < e.start + 10)
      add({ key: `start:${e.refId}:${ref}:${e.start}`, title: e.title, body: `${e.kind === 'habit' ? 'Habit · ' : ''}${min < e.start ? 'Starts' : 'Started'} at ${niceTime(`${String(Math.floor(e.start / 60)).padStart(2, '0')}:${String(e.start % 60).padStart(2, '0')}`)}`,
        url: e.kind === 'habit' ? `/?tab=track&focus=${e.refId}` : '/?tab=calendar', tag: `start:${e.refId}` })
  }

  // 2. morning brief
  const morning = s.briefMorning ?? '07:30'
  let briefNow = false
  if (morning && min >= toMin(morning) && min < toMin(morning) + 240) {
    const t = briefText(dailyBrief(st, ref), 'morning', min, s.currency, s.briefMoney !== false)
    if (t) { add({ key: `brief:${ref}`, ...t, url: '/?view=today', tag: 'brief' }); briefNow = !sent.has(`brief:${ref}`) }
  }

  // 3. day reminders (due, overdue, renewals, service, budgets), from the brief time until 10 PM
  const dayStart = Math.max(7 * 60, morning ? toMin(morning) : 8 * 60)
  if (min >= dayStart && min < 22 * 60) {
    const fresh = generateNotifications({ ...st, notifications: [] }, ref, now.toISOString()).filter((n) => !sent.has(`n:${n.key}`))
    const tab = (k: string) => (k === 'task' ? 'tasks' : k === 'backup' ? 'more' : k === 'maintenance' || k === 'warranty' || k === 'renewal' ? 'assets' : 'money')
    // the brief already lists today's items, so when it goes out the rest are marked without a separate alert
    const show = briefNow ? [] : fresh.slice(0, fresh.length > 3 ? 2 : 3)
    for (const n of fresh) {
      const shown = show.includes(n)
      add({ key: `n:${n.key}`, title: n.title, body: n.body, url: `/?tab=${tab(n.ref.kind)}&focus=${n.ref.id}`, tag: n.key, silent: !shown })
    }
    const rest = fresh.length - show.length
    if (!briefNow && rest > 0) add({ key: `more:${ref}:${now.toISOString().slice(0, 16)}`, title: `${rest} more reminder${rest > 1 ? 's' : ''}`, body: fresh.slice(show.length, show.length + 3).map((n) => n.title).join(', '), url: '/?tab=more', tag: 'more' })
  }

  // 4. evening nudge
  const evening = s.briefEvening ?? ''
  if (evening && min >= toMin(evening) && min < toMin(evening) + 180) {
    const t = briefText(dailyBrief(st, ref), 'evening', min, s.currency)
    add(t ? { key: `eve:${ref}`, ...t, url: '/?tab=home', tag: 'evening' } : { key: `eve:${ref}`, title: '', body: '', silent: true })
  }

  // 5. month review on the 1st
  const prev = periodRange('month', ref, -1)
  const mkey = `month-report-${prev.from.slice(0, 7)}`
  if (monthReportDue(s, ref, min, sent.has(mkey))) {
    const i = insights(st, prev.from, prev.to, ref)
    const h = Math.round(i.focusMin / 6) / 10
    const parts = [`${i.tasks.done} task${i.tasks.done === 1 ? '' : 's'} done`]
    if (i.tasks.done) parts.push(`${Math.round((i.tasks.onTime / i.tasks.done) * 100)}% on time`)
    if (i.focusMin) parts.push(`${h} h focus`)
    add({ key: mkey, title: `Your ${prev.label.split(' ')[0]} in review is ready`, body: `${parts.join(', ')}. Tap to see more.`, url: '/?tab=track&focus=insights', tag: 'month-report' })
  }
  return out
}
