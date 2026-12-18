// Sample data for "Try with sample data": one believable person's life, filled in enough
// that every page has something real to show (history for charts, streaks, balances...).
// Kept out of store.ts so it only loads with the guide.
import { addDays, addMonths, parse, today } from './dates.js'
import { uid } from './engine.js'
import { ME } from './ledger.js'
import { emptyState } from './state.js'
import type { Completion, FocusSession, Habit, ManualExpense, Plan, State, Task } from './types.js'

/** Small repeatable "random" number in [0, 1) so the sample looks the same every time. */
const rnd = (i: number) => (((i * 9301 + 49297) % 233280) + 233280) % 233280 / 233280

const weekday = (d: string) => { const [y, m, dd] = parse(d); return new Date(Date.UTC(y, m - 1, dd)).getUTCDay() }
const monday = (d: string) => addDays(d, -((weekday(d) + 6) % 7))
const at = (d: string, hhmm: string) => `${d}T${hhmm}:00.000Z`

/** Daily (or weekday-only) completions for the last `days` days, newest first, with a few skipped. */
function dailyHistory(t: string, days: number, opts: { seed: number; weekdays?: number[]; est?: number; spread?: number; skipEvery?: number }): Completion[] {
  const out: Completion[] = []
  for (let k = 1; k <= days; k++) {
    const d = addDays(t, -k)
    if (opts.weekdays && !opts.weekdays.includes(weekday(d))) continue
    const r = rnd(opts.seed + k)
    if (opts.skipEvery && r < 1 / opts.skipEvery) { out.push({ id: uid(), dueDate: d, doneDate: d, skipped: true }); continue }
    const c: Completion = { id: uid(), dueDate: d, doneDate: d }
    if (opts.est) { c.estimateMin = opts.est; c.actualMin = Math.round(opts.est * (1 + (r - 0.35) * (opts.spread ?? 0.4)) / 5) * 5 }
    out.push(c)
  }
  return out
}

/** Habit log for the last `days` days: done on most planned days, a streak running up to yesterday. */
function habitLog(t: string, days: number, h: Pick<Habit, 'days' | 'target'>, seed: number, rate: number, streak: number): Record<string, number> {
  const log: Record<string, number> = {}
  for (let k = 1; k <= days; k++) {
    const d = addDays(t, -k)
    if (h.days?.length && !h.days.includes(weekday(d))) continue
    const done = k <= streak || rnd(seed + k) < rate
    if (done) log[d] = h.target
    else if (h.target > 1) log[d] = Math.floor(h.target * rnd(seed + k * 3) * 0.7)
  }
  return log
}

export function sampleState(): State {
  const t = today()
  const s = emptyState()
  s.settings.onboarded = true
  s.settings.briefMorning = '07:00'
  s.settings.briefEvening = '21:00'
  s.settings.workStart = '09:00'
  s.settings.workEnd = '18:00'
  s.settings.workDays = [1, 2, 3, 4, 5, 6]
  const old = addDays(t, -90)

  /* ---------- Things you own ---------- */
  const bike = uid()
  const ro = uid()
  const ac = uid()
  const car = uid()
  s.assets = [
    {
      id: bike, name: 'Splendor bike', type: 'vehicle', categoryId: 'vehicle', make: 'Hero', model: 'Splendor Plus',
      identifier: 'TN 38 AB 1234', purchaseDate: addMonths(t, -30), purchasePrice: 82000, meterUnit: 'km', createdAt: old,
      readings: [
        { id: uid(), date: addDays(t, -70), value: 12000 },
        { id: uid(), date: addDays(t, -30), value: 13800 },
        { id: uid(), date: addDays(t, -2), value: 14820 },
      ],
    },
    {
      id: car, name: 'Swift car', type: 'vehicle', categoryId: 'vehicle', make: 'Maruti Suzuki', model: 'Swift VXi',
      identifier: 'TN 38 CK 5521', purchaseDate: addMonths(t, -40), purchasePrice: 640000, meterUnit: 'km', createdAt: old,
      readings: [
        { id: uid(), date: addDays(t, -120), value: 31200 },
        { id: uid(), date: addDays(t, -45), value: 35400 },
        { id: uid(), date: addDays(t, -5), value: 38900 },
      ],
    },
    {
      id: ro, name: 'Kitchen RO purifier', type: 'appliance', categoryId: 'home', make: 'Kent', purchaseDate: addMonths(t, -11), purchasePrice: 16500,
      warrantyUntil: addDays(t, 20), readings: [], createdAt: old,
    },
    {
      id: ac, name: 'Bedroom AC', type: 'appliance', categoryId: 'home', make: 'Daikin', model: '1.5 ton inverter', purchaseDate: addMonths(t, -20), purchasePrice: 42000,
      currentValue: 30000, valueAsOf: addMonths(t, -1), warrantyUntil: addMonths(t, 16), readings: [], createdAt: old,
    },
  ]
  s.schedules = [
    { id: uid(), assetId: bike, title: 'Engine oil change', meterEvery: 3000, timeEvery: 6, timeUnit: 'month', baselineDate: addDays(t, -70), baselineReading: 12000, reminderDays: 7, reminderUnits: 300,
      records: [{ id: uid(), date: addDays(t, -70), reading: 12000, cost: 650, provider: 'Sri Murugan Motors' }, { id: uid(), date: addDays(t, -250), reading: 9000, cost: 600, provider: 'Sri Murugan Motors' }] },
    { id: uid(), assetId: bike, title: 'Chain clean and lube', meterEvery: 600, baselineDate: addDays(t, -30), baselineReading: 13800, reminderDays: 7, reminderUnits: 100, records: [] },
    { id: uid(), assetId: car, title: 'Periodic service (oil + filter)', meterEvery: 10000, timeEvery: 12, timeUnit: 'month', baselineDate: addMonths(t, -10), baselineReading: 30000, reminderDays: 14, reminderUnits: 1000,
      records: [{ id: uid(), date: addMonths(t, -10), reading: 30000, cost: 6400, provider: 'Maruti service, Gandhipuram' }] },
    { id: uid(), assetId: car, title: 'Wheel alignment', meterEvery: 5000, timeEvery: 6, timeUnit: 'month', baselineDate: addDays(t, -45), baselineReading: 35400, reminderDays: 7, records: [{ id: uid(), date: addDays(t, -45), reading: 35400, cost: 500 }] },
    { id: uid(), assetId: ro, title: 'Filter change', timeEvery: 6, timeUnit: 'month', baselineDate: addMonths(addDays(t, 4), -6), reminderDays: 7, records: [] },
    { id: uid(), assetId: ac, title: 'Filter clean', timeEvery: 1, timeUnit: 'month', baselineDate: addDays(t, -28), reminderDays: 3, records: [{ id: uid(), date: addDays(t, -28) }] },
    { id: uid(), assetId: ac, title: 'AC service', timeEvery: 6, timeUnit: 'month', baselineDate: addMonths(t, -4), reminderDays: 7, records: [{ id: uid(), date: addMonths(t, -4), cost: 899, provider: 'Cool Care' }] },
  ]

  /* ---------- Goals (made first so tasks and habits can point at them) ---------- */
  const japanSave = uid()
  const japan = uid()
  const fit = uid()
  const project = uid()
  const learn = uid()

  /* ---------- Tasks ---------- */
  const tilesId = uid()
  const licenceId = uid()
  const drawingsId = uid()
  const WD = [1, 2, 3, 4, 5]
  const task = (x: Partial<Task> & Pick<Task, 'title'>): Task => ({ id: uid(), priority: 'medium', status: 'active', reminders: [0], history: [], createdAt: addDays(t, -20), ...x })
  s.tasks = [
    // bills (show up on Money > Bills too)
    task({ title: 'Pay electricity bill', areaId: 'money', categoryId: 'bills', priority: 'high', dueDate: addDays(t, -1), amount: 1840, recurrence: { every: 2, unit: 'month', anchor: 'schedule' }, reminders: [3, 0], createdAt: old,
      history: [{ id: uid(), dueDate: addMonths(addDays(t, -1), -2), doneDate: addMonths(addDays(t, 1), -2), cost: 1760 }, { id: uid(), dueDate: addMonths(addDays(t, -1), -4), doneDate: addMonths(addDays(t, -1), -4), cost: 1920 }] }),
    task({ title: 'Home internet bill', areaId: 'money', categoryId: 'bills', dueDate: addDays(t, 9), amount: 799, autopay: true, recurrence: { every: 1, unit: 'month', anchor: 'schedule' }, createdAt: old,
      history: [1, 2, 3].map((k) => ({ id: uid(), dueDate: addMonths(addDays(t, 9), -k), doneDate: addMonths(addDays(t, 9), -k), cost: 799 })) }),
    task({ title: 'Pay property tax', areaId: 'money', categoryId: 'bills', priority: 'high', dueDate: addDays(t, 4), deadline: addDays(t, 6), amount: 3450, reminders: [7, 1, 0], tags: ['house'] }),
    task({ title: 'Renew vehicle insurance', areaId: 'money', categoryId: 'insurance', priority: 'urgent', dueDate: addDays(t, 12), assetId: bike, recurrence: { every: 1, unit: 'year', anchor: 'schedule' }, reminders: [30, 7, 1] }),

    // home
    task({ title: 'Water the plants', areaId: 'home', categoryId: 'home', priority: 'low', dueDate: t, recurrence: { every: 3, unit: 'day', anchor: 'completion' }, createdAt: old,
      history: [3, 6, 9, 13, 16, 19, 22, 26].map((k) => ({ id: uid(), dueDate: addDays(t, -k), doneDate: addDays(t, -k) })) }),
    task({ title: 'Call plumber about kitchen tap', areaId: 'home', categoryId: 'home', dueDate: addDays(t, 2), waiting: { who: 'Plumber', since: addDays(t, -2), followUp: addDays(t, 1) } }),
    task({ id: tilesId, title: 'Buy tiles for bathroom', areaId: 'home', categoryId: 'shopping', dueDate: addDays(t, 3), tags: ['house'], notes: 'Anti-skid, 1 x 1 ft, about 60 pieces.' }),
    task({ title: 'Tile the bathroom floor', areaId: 'home', categoryId: 'home', priority: 'medium', dueDate: addDays(t, 8), blockedBy: [tilesId], durationMin: 240, tags: ['house'] }),
    task({ title: 'Sort old house documents', areaId: 'home', priority: 'low', createdAt: addDays(t, -48) }),

    // a few timed blocks so the calendar has a realistic week
    task({ title: 'Morning walk', areaId: 'health', categoryId: 'health', priority: 'low', dueDate: t, dueTime: '06:30', durationMin: 45, goalId: fit, recurrence: { every: 1, unit: 'day', anchor: 'schedule' }, createdAt: old,
      history: dailyHistory(t, 28, { seed: 11, est: 45, spread: 0.3, skipEvery: 7 }) }),
    task({ title: 'Gym', areaId: 'health', categoryId: 'health', dueDate: addDays(t, 1), dueTime: '18:30', durationMin: 60, goalId: fit, recurrence: { every: 2, unit: 'day', anchor: 'schedule' }, createdAt: old,
      history: [1, 3, 5, 7, 9, 13, 15, 17, 19, 21].map((k, i) => ({ id: uid(), dueDate: addDays(t, -k), doneDate: addDays(t, -k), estimateMin: 60, actualMin: 70 + (i % 3) * 5 })) }),
    task({ title: 'Doctor appointment', areaId: 'health', categoryId: 'health', priority: 'high', dueDate: addDays(t, 3), dueTime: '16:30', durationMin: 45, reminders: [1, 0], notes: 'Take last blood test report.' }),
    task({ title: 'Team stand-up', areaId: 'career', dueDate: t, dueTime: '09:30', durationMin: 30, recurrence: { every: 1, unit: 'day', anchor: 'schedule', weekdays: WD }, createdAt: old,
      history: dailyHistory(t, 28, { seed: 31, weekdays: WD, est: 30, spread: 0.5 }) }),
    task({ title: 'Site visit: Ramesh house', areaId: 'career', priority: 'high', dueDate: t, dueTime: '10:30', durationMin: 120, goalId: project, tags: ['site'],
      steps: [{ id: uid(), title: 'Check column shuttering', done: true }, { id: uid(), title: 'Measure slab level', done: false }, { id: uid(), title: 'Photos for the owner', done: false }] }),
    task({ title: 'Review site estimates', areaId: 'career', dueDate: t, dueTime: '15:00', durationMin: 90, tags: ['site'],
      pushes: [{ from: addDays(t, -4), to: addDays(t, -3), at: at(addDays(t, -4), '09:00'), how: 'edit' }, { from: addDays(t, -3), to: addDays(t, -1), at: at(addDays(t, -3), '09:00'), how: 'snooze' }, { from: addDays(t, -1), to: t, at: at(addDays(t, -1), '09:00'), how: 'drag' }] }),
    task({ title: 'Supplier call: cement order', areaId: 'career', categoryId: 'bills', dueDate: addDays(t, 1), dueTime: '11:00', durationMin: 45, tags: ['site'], waiting: { who: 'Ultratech dealer', since: addDays(t, -3), followUp: addDays(t, 1) } }),
    task({ id: drawingsId, title: 'Finish structural drawings', areaId: 'career', priority: 'urgent', dueDate: addDays(t, 2), deadline: `${addDays(t, 4)}T17:00`, durationMin: 180, goalId: project, tags: ['site'] }),
    task({ title: 'Send drawings to the owner', areaId: 'career', priority: 'high', dueDate: addDays(t, 4), blockedBy: [drawingsId], goalId: project, tags: ['site'] }),
    task({ title: 'Plan next week', areaId: 'growth', dueDate: addDays(t, (7 - weekday(t)) % 7), dueTime: '20:00', durationMin: 30, recurrence: { every: 1, unit: 'week', anchor: 'schedule' }, createdAt: old,
      history: [1, 2, 3].map((k) => { const d = addDays(addDays(t, (7 - weekday(t)) % 7), -7 * k); return { id: uid(), dueDate: d, doneDate: d, estimateMin: 30, actualMin: 25 } }) }),
    task({ id: licenceId, title: 'Renew trade licence', areaId: 'career', categoryId: 'bills', priority: 'high', dueDate: addDays(t, 10),
      steps: [{ id: uid(), title: 'Collect old licence papers', done: true }, { id: uid(), title: 'Fill in the renewal form', done: false }, { id: uid(), title: 'Pay the fee', done: false }], doneWithSteps: true }),

    // family, education, travel
    task({ title: 'Kids tuition pickup', areaId: 'education', categoryId: 'education', dueDate: t, dueTime: '17:30', durationMin: 30, recurrence: { every: 1, unit: 'day', anchor: 'schedule', weekdays: WD }, createdAt: old,
      history: dailyHistory(t, 21, { seed: 51, weekdays: WD }) }),
    task({ title: 'Lunch with family', categoryId: 'food', priority: 'low', dueDate: addDays(t, 2), dueTime: '13:00', durationMin: 60, tags: ['family'] }),
    task({ title: 'Pay school term fees', areaId: 'education', categoryId: 'education', priority: 'high', dueDate: addDays(t, 6), amount: 18500, reminders: [7, 2, 0], tags: ['family'] }),
    task({ title: 'Apply for passport renewal', areaId: 'travel', priority: 'medium', dueDate: addDays(t, 20), reminders: [3, 0], goalId: japan,
      steps: [{ id: uid(), title: 'Book a slot on the Passport Seva site', done: false }, { id: uid(), title: 'Keep address proof ready', done: false }] }),
    task({ title: 'Book Japan flight tickets', areaId: 'travel', priority: 'low', dueDate: addMonths(t, 3), goalId: japan }),

    // inbox and someday ideas
    task({ title: 'Look up a tile shop with a showroom', areaId: 'home', priority: 'low', inbox: true, createdAt: addDays(t, -1) }),
    task({ title: 'Ask Kumar about the scaffolding rental', priority: 'low', inbox: true, createdAt: t }),
    task({ title: 'Learn basic Japanese', areaId: 'growth', priority: 'low', someday: true, goalId: japan }),
    task({ title: 'Start a terrace vegetable garden', areaId: 'hobbies', priority: 'low', someday: true }),

    // done recently, so Insights has a week to show
    task({ title: 'Book train tickets to Madurai', areaId: 'travel', status: 'done', dueDate: addDays(t, -3), history: [{ id: uid(), dueDate: addDays(t, -3), doneDate: addDays(t, -3), estimateMin: 20, actualMin: 15 }] }),
    task({ title: 'Collect soil test report', areaId: 'career', status: 'done', dueDate: addDays(t, -6), tags: ['site'], goalId: project, history: [{ id: uid(), dueDate: addDays(t, -6), doneDate: addDays(t, -5) }] }),
    task({ title: 'Fix the gate hinge', areaId: 'home', status: 'done', dueDate: addDays(t, -9), history: [{ id: uid(), dueDate: addDays(t, -9), doneDate: addDays(t, -9), cost: 350, estimateMin: 30, actualMin: 60 }] }),
    task({ title: 'Finish online AutoCAD module 3', areaId: 'growth', status: 'done', dueDate: addDays(t, -4), goalId: learn, history: [{ id: uid(), dueDate: addDays(t, -4), doneDate: addDays(t, -4), estimateMin: 90, actualMin: 120 }] }),
  ]

  /* ---------- An imported plan (Plans page) ---------- */
  const planId = uid()
  const planStart = addDays(t, -7)
  const plan: Plan = { id: planId, name: 'Ramesh house: slab week', startDate: planStart, loop: false, cycleDays: 21, repeatsOn: true, paused: false, createdAt: planStart, areaId: 'career' }
  s.plans = [plan]
  const rows: [number, string, string, number][] = [
    [-7, 'Mark the column positions', '08:00', 120], [-5, 'Column steel check', '08:00', 90], [-2, 'Pour columns', '07:30', 240],
    [2, 'Slab shuttering check', '08:00', 120], [5, 'Pour the roof slab', '06:30', 360], [6, 'Start curing (water twice a day)', '07:00', 30],
  ]
  rows.forEach(([d, title, time, mins], i) => {
    const date = addDays(t, d)
    const done = date < t
    s.tasks.push(task({ title, areaId: 'career', dueDate: date, dueTime: time, durationMin: mins, planId, planOrder: i, planRepeat: 'none', goalId: project, tags: ['site'],
      ...(done ? { status: 'done' as const, history: [{ id: uid(), dueDate: date, doneDate: date }] } : {}), createdAt: planStart }))
  })

  // sample tasks are never sent to Google Calendar
  s.tasks = s.tasks.map((x) => ({ ...x, sample: true }))

  /* ---------- Your own task template ---------- */
  s.templates = [
    { id: uid(), name: 'Site visit', title: 'Site visit: ', steps: ['Check drawings before leaving', 'Measure and take photos', 'Note material needed', 'Update the owner'], areaId: 'career', tags: ['site'], durationMin: 120, priority: 'high', createdAt: old },
  ]

  /* ---------- Habits (Track page) ---------- */
  const habitStart = addDays(t, -131)
  const habits: Omit<Habit, 'log'>[] = [
    { id: uid(), name: 'Drink 8 glasses of water', color: '#4f8cff', target: 8, areaId: 'health', createdAt: habitStart },
    { id: uid(), name: 'Read 20 minutes', color: '#a78bfa', target: 1, time: '21:30', durationMin: 20, areaId: 'growth', goalId: learn, createdAt: habitStart },
    { id: uid(), name: 'Meditate', color: '#22c3a6', target: 1, days: [1, 2, 3, 4, 5], time: '06:00', durationMin: 15, areaId: 'health', goalId: fit, createdAt: habitStart },
    { id: uid(), name: 'No sugar', color: '#f2b134', target: 1, areaId: 'health', createdAt: addDays(t, -40) },
  ]
  const shape = [[0.75, 9], [0.65, 4], [0.85, 12], [0.55, 2]] as const
  s.habits = habits.map((h, i) => ({ ...h, log: habitLog(t, i === 3 ? 40 : 130, h, 100 * (i + 1), shape[i][0], shape[i][1]) }))

  /* ---------- Focus sessions ---------- */
  const focus: [number, string, number, string, boolean][] = [
    [0, 'Finish structural drawings', 50, '05:00', true], [-1, 'Finish structural drawings', 50, '04:30', true], [-1, 'Review site estimates', 25, '09:30', false],
    [-2, 'AutoCAD practice', 50, '13:30', true], [-3, 'Site report', 25, '05:00', true], [-4, 'Finish online AutoCAD module 3', 50, '14:00', true],
    [-5, 'Bills and paperwork', 25, '12:30', true], [-6, 'Site report', 50, '05:00', true], [-8, 'AutoCAD practice', 50, '13:30', true],
    [-9, 'Plan the slab week', 25, '04:30', true], [-11, 'Reading', 25, '16:00', true], [-12, 'Site report', 50, '05:00', true],
  ]
  const area = (title: string) => (/AutoCAD|Reading/.test(title) ? 'growth' : /Bills/.test(title) ? 'money' : 'career')
  s.focusSessions = focus.map(([d, title, minutes, time, completed]): FocusSession => {
    const tk = s.tasks.find((x) => x.title === title)
    return { id: uid(), title, start: at(addDays(t, d), time), minutes: completed ? minutes : Math.round(minutes * 0.6), completed, areaId: area(title), ...(tk ? { taskId: tk.id } : {}) }
  })

  /* ---------- Weekly review notes ---------- */
  s.reviews = [
    { id: addDays(monday(t), -7), notes: 'Columns poured on time. Kept pushing the estimates review, do it first thing Monday. Walked 6 of 7 days.' },
    { id: addDays(monday(t), -14), notes: 'Too many site calls. Try batching supplier calls after 11.' },
  ]

  /* ---------- Subscriptions ---------- */
  s.subscriptions = [
    { id: uid(), name: 'Mobile postpaid', amount: 399, cycleEvery: 1, cycleUnit: 'month', nextRenewal: addDays(t, 5), status: 'active', categoryId: 'bills', autopay: true, reminders: [3, 1],
      payments: [1, 2, 3].map((k) => ({ id: uid(), date: addMonths(addDays(t, 5), -k), amount: 399 })), createdAt: old },
    { id: uid(), name: 'Music streaming', amount: 119, cycleEvery: 1, cycleUnit: 'month', nextRenewal: addDays(t, 2), trialEnds: addDays(t, 2), status: 'trial', categoryId: 'entertainment', reminders: [3, 1], payments: [], createdAt: addDays(t, -28) },
    { id: uid(), name: 'Video streaming', amount: 1499, cycleEvery: 1, cycleUnit: 'year', nextRenewal: addMonths(t, 7), status: 'active', categoryId: 'entertainment', reminders: [7, 1], payments: [{ id: uid(), date: addMonths(t, -5), amount: 1499 }], createdAt: old },
    { id: uid(), name: 'Cloud storage 100 GB', amount: 1300, cycleEvery: 1, cycleUnit: 'year', nextRenewal: addMonths(t, 4), status: 'active', categoryId: 'other', reminders: [7, 1], payments: [], createdAt: old },
    { id: uid(), name: 'Gym membership', amount: 1200, cycleEvery: 1, cycleUnit: 'month', nextRenewal: addDays(t, 14), status: 'active', categoryId: 'health', reminders: [3], payments: [1, 2].map((k) => ({ id: uid(), date: addMonths(addDays(t, 14), -k), amount: 1200 })), createdAt: old },
    { id: uid(), name: 'News app', amount: 99, cycleEvery: 1, cycleUnit: 'month', nextRenewal: addDays(t, 20), status: 'cancelled', cancelledAt: addDays(t, -10), categoryId: 'entertainment', reminders: [1], payments: [], createdAt: old },
  ]

  /* ---------- Money in ---------- */
  const first = t.slice(0, 8) + '01'
  const fifth = t.slice(0, 8) + '05'
  s.incomes = [
    { id: uid(), name: 'Salary', type: 'salary', amount: 65000, every: 1, unit: 'month', nextDate: addMonths(first, 1), anchorDay: 1, active: true, createdAt: old,
      receipts: [0, 1, 2, 3, 4, 5].map((k) => ({ id: uid(), date: addMonths(first, -k), amount: 65000 })) },
    { id: uid(), name: 'House rent received', type: 'rent', amount: 9000, every: 1, unit: 'month', nextDate: addMonths(fifth, fifth <= t ? 1 : 0), anchorDay: 5, active: true, createdAt: old,
      receipts: [0, 1, 2, 3, 4, 5].map((k) => ({ id: uid(), date: addMonths(fifth, -k), amount: 9000 })).filter((r) => r.date <= t) },
    { id: uid(), name: 'Design consulting', type: 'freelance', amount: 12000, active: true, createdAt: old, notes: 'Paid per drawing set',
      receipts: [{ id: uid(), date: addDays(t, -18), amount: 12000 }, { id: uid(), date: addDays(t, -52), amount: 8000 }, { id: uid(), date: addDays(t, -95), amount: 15000 }] },
  ]
  s.received = [
    { id: uid(), date: addDays(t, -4), amount: 1999, kind: 'refund', from: 'Shoe shop', note: 'Returned shoes', createdAt: t },
    { id: uid(), date: addDays(t, -9), amount: 3000, kind: 'onetime', from: 'Appa', note: 'For the bike service', createdAt: t },
    { id: uid(), date: addDays(t, -12), amount: 5000, kind: 'gift', from: 'Uncle', note: 'Birthday', createdAt: t },
    { id: uid(), date: addDays(t, -16), amount: 1450, kind: 'reimbursed', from: 'Office', note: 'Site travel', createdAt: t },
    { id: uid(), date: addDays(t, -25), amount: 250, kind: 'cashback', from: 'UPI app', createdAt: t },
  ]

  /* ---------- Money out: six months of everyday spending ---------- */
  const exp: [number, number, string, string][] = []
  for (let m = 0; m < 6; m++) {
    const o = -30 * m
    exp.push(
      [o - 3, 8500, 'bills', 'Personal loan EMI'], [o - 1, 4000, 'home', 'House help salary'], [o - 4, 2500, 'education', 'School van'],
      [o - 15, 2200, 'food', 'Groceries top-up'], [o - 20, 1800, 'food', 'Family dinner'], [o - 9, 900 + m * 50, 'health', 'Medicines'],
      [o - 1, 2400 + m * 300, 'food', 'Monthly groceries'], [o - 3, 640, 'food', 'Vegetables and milk'], [o - 10, 580, 'food', 'Vegetables and milk'], [o - 17, 720, 'food', 'Vegetables and milk'],
      [o - 2, 850, 'transport', 'Petrol'], [o - 12, 900, 'transport', 'Petrol'], [o - 22, 800, 'transport', 'Petrol'],
      [o - 6, 380, 'food', 'Dinner out'], [o - 14, 520, 'food', 'Biryani order'],
    )
  }
  exp.push(
    [-5, 1999, 'shopping', 'Shoes'], [-8, 450, 'entertainment', 'Movie'], [-11, 1200, 'health', 'Medicines'], [-19, 2600, 'home', 'Plumbing parts'],
    [-40, 3200, 'shopping', 'Clothes'], [-44, 650, 'health', 'Lab test'], [-55, 4200, 'home', 'Paint for the gate'], [-70, 2500, 'education', 'School books'], [-78, 700, 'entertainment', 'Cricket match tickets'],
  )
  s.manualExpenses = exp.filter(([d]) => d <= 0).map(([d, amount, categoryId, note]): ManualExpense => ({ id: uid(), date: addDays(t, d), amount, categoryId, note }))
  s.budgets = [
    { id: uid(), name: 'Monthly spending', amount: 45000, period: 'month', createdAt: old },
    { id: uid(), name: 'Food & groceries', categoryId: 'food', amount: 9000, period: 'month', warnAt: 0.8, createdAt: old },
    { id: uid(), name: 'Fuel', categoryId: 'transport', amount: 900, period: 'week', createdAt: old },
    { id: uid(), name: 'Shopping this quarter', categoryId: 'shopping', amount: 8000, period: 'quarter', createdAt: old },
  ]

  /* ---------- People who owe you, or you owe ---------- */
  s.people = [
    { id: uid(), name: 'Kumar', dueDate: addDays(t, 10), note: 'For his shop deposit', createdAt: addDays(t, -60),
      entries: [{ id: uid(), date: addDays(t, -60), kind: 'lent', amount: 10000 }, { id: uid(), date: addDays(t, -20), kind: 'repaid', amount: 4000 }] },
    { id: uid(), name: 'Ravi', note: 'Paid my share at the hardware shop', createdAt: addDays(t, -7),
      entries: [{ id: uid(), date: addDays(t, -7), kind: 'borrowed', amount: 2000 }] },
    { id: uid(), name: 'Selvi akka', createdAt: addDays(t, -40),
      entries: [{ id: uid(), date: addDays(t, -40), kind: 'lent', amount: 1500 }, { id: uid(), date: addDays(t, -15), kind: 'repaid', amount: 1500 }] },
  ]

  /* ---------- Shared and solo expense groups ---------- */
  const arun = uid()
  const priya = uid()
  const karthik = uid()
  const ooty = addDays(t, -24)
  s.groups = [
    { id: uid(), name: 'Ooty trip', categoryId: 'entertainment', countMyShare: true, createdAt: ooty,
      members: [{ id: ME, name: 'You' }, { id: arun, name: 'Arun' }, { id: priya, name: 'Priya' }, { id: karthik, name: 'Karthik' }],
      expenses: [
        { id: uid(), date: ooty, title: 'Hotel, 2 nights', amount: 9600, paidBy: ME, kind: 'expense', among: [ME, arun, priya, karthik] },
        { id: uid(), date: ooty, title: 'Fuel and toll', amount: 3200, paidBy: arun, kind: 'expense', among: [ME, arun, priya, karthik] },
        { id: uid(), date: addDays(ooty, 1), title: 'Dinner', amount: 2400, paidBy: priya, kind: 'expense', among: [ME, arun, priya, karthik] },
        { id: uid(), date: addDays(ooty, 1), title: 'Boat ride', amount: 900, paidBy: karthik, kind: 'expense', among: [arun, priya, karthik] },
        { id: uid(), date: addDays(ooty, 5), title: 'Settled up', amount: 2000, paidBy: karthik, kind: 'settle', to: ME },
      ] },
    { id: uid(), name: 'Bathroom repair', categoryId: 'home', countMyShare: true, createdAt: addDays(t, -19),
      members: [{ id: ME, name: 'You' }],
      expenses: [
        { id: uid(), date: addDays(t, -19), title: 'Pipes and fittings', amount: 2600, paidBy: ME, kind: 'expense', among: [ME] },
        { id: uid(), date: addDays(t, -6), title: 'Plumber labour', amount: 1500, paidBy: ME, kind: 'expense', among: [ME] },
      ] },
  ]

  /* ---------- Trading journal ---------- */
  s.trades = [
    { id: uid(), symbol: 'TCS', market: 'stocks', side: 'long', qty: 10, entryPrice: 3420, entryDate: addDays(t, -60), exitPrice: 3615, exitDate: addDays(t, -21), fees: 85, strategy: 'Swing', createdAt: addDays(t, -60) },
    { id: uid(), symbol: 'INFY', market: 'stocks', side: 'long', qty: 15, entryPrice: 1580, entryDate: addDays(t, -35), exitPrice: 1532, exitDate: addDays(t, -12), fees: 60, strategy: 'Swing', notes: 'Exited on stop loss', createdAt: addDays(t, -35) },
    { id: uid(), symbol: 'NIFTY FUT', market: 'fno', side: 'short', qty: 25, entryPrice: 24350, entryDate: addDays(t, -9), exitPrice: 24210, exitDate: addDays(t, -8), fees: 240, strategy: 'Intraday', createdAt: addDays(t, -9) },
    { id: uid(), symbol: 'HDFCBANK', market: 'stocks', side: 'long', qty: 20, entryPrice: 1640, entryDate: addDays(t, -14), lastPrice: 1702, fees: 40, strategy: 'Long term', createdAt: addDays(t, -14) },
    { id: uid(), symbol: 'GOLDBEES', market: 'mf', side: 'long', qty: 100, entryPrice: 62.4, entryDate: addDays(t, -45), lastPrice: 66.1, strategy: 'Long term', createdAt: addDays(t, -45) },
  ]

  /* ---------- Net worth ---------- */
  s.accounts = [
    { id: uid(), name: 'Savings account', kind: 'bank', balance: 185000, asOf: t, liability: false, createdAt: old },
    { id: uid(), name: 'Fixed deposit', kind: 'fd', balance: 100000, asOf: addDays(t, -30), liability: false, createdAt: old },
    { id: uid(), name: 'Gold jewellery', kind: 'gold', balance: 240000, asOf: addMonths(t, -2), liability: false, createdAt: old },
    { id: uid(), name: 'Cash at home', kind: 'cash', balance: 6000, asOf: t, liability: false, createdAt: old },
    { id: uid(), name: 'Personal loan', kind: 'loan', balance: 60000, asOf: t, liability: true, createdAt: old },
    { id: uid(), name: 'Credit card', kind: 'card', balance: 14500, asOf: t, liability: true, createdAt: old },
  ]
  // a few past months so the net worth chart has a history
  s.netWorthSnaps = [6, 5, 4, 3, 2, 1].map((k, i) => {
    const total = 1020000 + i * 26000 + (i === 3 ? -12000 : 0)
    const liabilities = 98000 - i * 6000
    return { id: addMonths(t, -k).slice(0, 7), date: addMonths(t, -k), total, assets: total + liabilities, liabilities, parts: {} }
  })

  /* ---------- Renewals and documents ---------- */
  s.renewals = [
    { id: uid(), title: 'Splendor bike insurance', kind: 'insurance', assetId: bike, provider: 'ICICI Lombard', expires: addDays(t, 18), cost: 1850, reminders: [30, 7, 1], every: 1, unit: 'year',
      history: [{ id: uid(), date: addDays(addMonths(t, -12), 16), expires: addDays(t, 18), cost: 1720 }], createdAt: old },
    { id: uid(), title: 'Splendor bike PUC', kind: 'puc', assetId: bike, expires: addDays(t, 75), reminders: [30, 7, 1], every: 6, unit: 'month', history: [], createdAt: old },
    { id: uid(), title: 'Swift car insurance', kind: 'insurance', assetId: car, provider: 'HDFC Ergo', expires: addMonths(t, 5), cost: 14200, reminders: [30, 7, 1], every: 1, unit: 'year', history: [], createdAt: old },
    { id: uid(), title: 'FASTag recharge', kind: 'fastag', assetId: car, expires: addDays(t, 6), cost: 500, reminders: [3, 1], history: [], createdAt: old },
    { id: uid(), title: 'Family health insurance', kind: 'health', provider: 'Star Health', expires: addMonths(t, 2), cost: 21800, reminders: [30, 7, 1], every: 1, unit: 'year', history: [], createdAt: old },
    { id: uid(), title: 'Passport', kind: 'passport', number: 'K1234567', expires: addMonths(t, 4), reminders: [90, 30, 7], history: [], createdAt: old },
    { id: uid(), title: 'Driving licence', kind: 'licence', expires: addMonths(t, 26), reminders: [60, 30], history: [], createdAt: old },
    { id: uid(), title: 'RO yearly maintenance (AMC)', kind: 'amc', assetId: ro, provider: 'Kent', expires: addMonths(t, -1), cost: 2400, reminders: [15, 3], every: 1, unit: 'year', history: [], notRenewing: true, createdAt: old },
  ]

  /* ---------- Savings and goals ---------- */
  s.savingsGoals = [
    { id: japanSave, name: 'Japan trip 2027', target: 300000, targetDate: addMonths(t, 10), color: '#8c9bff', createdAt: addMonths(t, -3),
      deposits: [addMonths(t, -2), addMonths(t, -1), addDays(t, -3)].map((date) => ({ id: uid(), date, amount: 25000 })) },
    { id: uid(), name: 'Emergency fund', target: 200000, color: '#22c3a6', createdAt: old,
      deposits: [addMonths(t, -3), addMonths(t, -2), addMonths(t, -1)].map((date, i) => ({ id: uid(), date, amount: 30000 + i * 5000 })) },
    { id: uid(), name: 'New laptop', target: 80000, targetDate: addMonths(t, 4), color: '#f2b134', createdAt: addMonths(t, -2),
      deposits: [{ id: uid(), date: addMonths(t, -2), amount: 15000 }, { id: uid(), date: addDays(t, -10), amount: 10000 }, { id: uid(), date: addDays(t, -2), amount: -5000 }] },
  ]
  s.goals = [
    { id: japan, name: 'Japan 2027', color: '#8c9bff', targetDate: addMonths(t, 10), savingsGoalId: japanSave, areaId: 'travel', createdAt: addMonths(t, -3) },
    { id: project, name: 'Hand over Ramesh house', color: '#4f8cff', targetDate: addMonths(t, 3), areaId: 'career', note: 'Ground floor done, first floor slab next.', createdAt: addMonths(t, -2) },
    { id: fit, name: 'Lose 5 kg', color: '#e377c2', targetDate: addMonths(t, 4), areaId: 'health', createdAt: addMonths(t, -2) },
    { id: uid(), name: 'Pay off the bike loan', color: '#f2b134', areaId: 'money', done: true, doneAt: addDays(t, -3), createdAt: addMonths(t, -8) },
    { id: learn, name: 'Get better at AutoCAD', color: '#a78bfa', areaId: 'growth', createdAt: addMonths(t, -2) },
  ]
  return s
}
