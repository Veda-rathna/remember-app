import type { Unit } from './dates.js'

export type Priority = 'low' | 'medium' | 'high' | 'urgent'
export type MeterUnit = 'km' | 'mi' | 'hours' | 'litres' | 'cycles'
export type AssetType = 'vehicle' | 'appliance' | 'electronics' | 'property' | 'machine' | 'other'
export type SubStatus = 'trial' | 'active' | 'paused' | 'cancelled'

export interface Category {
  id: string
  name: string
  color: string
}

export interface Recurrence {
  every: number
  unit: Unit
  /** 'schedule': next = previous due + interval. 'completion': next = done date + interval. */
  anchor: 'schedule' | 'completion'
  anchorDay?: number
  /** only on these weekdays (0 = Sunday … 6 = Saturday); used with every=1, unit='day' */
  weekdays?: number[]
}

export interface Completion {
  id: string
  dueDate: string
  doneDate: string
  cost?: number
  notes?: string
  skipped?: boolean
  missed?: number
  /** T5: minutes it really took */
  actualMin?: number
  /** T5: the estimate (task length) at the time it was done */
  estimateMin?: number
}

export interface TaskStep { id: string; title: string; done: boolean }
export interface Waiting { who: string; since: string; followUp?: string }
export interface Push { from?: string; to: string; at: string; how?: 'snooze' | 'edit' | 'drag' | 'tomorrow' | 'review' }

/** L1: a part of life (Career, Health...). Separate from money categories. */
export interface LifeArea {
  id: string
  name: string
  color: string
  hidden?: boolean
  createdAt?: string
}

/** T6: a reusable task, or just a checklist */
export interface TaskTemplate {
  id: string
  name: string
  title: string
  steps: string[]
  notes?: string
  areaId?: string
  categoryId?: string
  tags?: string[]
  durationMin?: number
  priority: Priority
  createdAt: string
  starter?: boolean
}

export interface Task {
  id: string
  title: string
  notes?: string
  categoryId?: string
  priority: Priority
  status: 'active' | 'done' | 'archived'
  dueDate?: string
  dueTime?: string
  recurrence?: Recurrence
  assetId?: string
  /** days before the due date; 0 = on the day */
  reminders: number[]
  snoozedUntil?: string
  history: Completion[]
  createdAt: string
  /** start time length in minutes, used for clash checks */
  durationMin?: number
  /** optional hard deadline: 'YYYY-MM-DD' or 'YYYY-MM-DDTHH:mm' */
  deadline?: string
  /** set when the task came from an imported plan */
  planId?: string
  /** the row's own repeat setting, kept so repeats can be switched off and on */
  planRepeat?: RepeatKind
  /** position in the plan (for export / ordering) */
  planOrder?: number
  /** free-form labels, lower case, without the # */
  tags?: string[]
  goalId?: string
  /** files kept on the server; only the metadata lives here */
  attachments?: Attachment[]
  /** bill amount, recorded as the cost when it is paid */
  amount?: number
  /** paid automatically (bank autopay / standing instruction): marked paid on the due date */
  autopay?: boolean
  /** came from Google Calendar */
  source?: 'google'
  /** made by "Show me with sample data"; never sent to Google Calendar */
  sample?: boolean
  /** T1: small steps inside the task */
  steps?: TaskStep[]
  /** T1: mark the task done when the last step is ticked */
  doneWithSteps?: boolean
  /** T2: captured without sorting; lives in the Inbox until sorted */
  inbox?: boolean
  /** T3: blocked on someone or something outside */
  waiting?: Waiting
  /** T4: every time the date was pushed later (snooze, edit, drag) */
  pushes?: Push[]
  /** T7: ids of tasks that must be done before this one can start */
  blockedBy?: string[]
  /** L1: life area id */
  areaId?: string
  /** T10: parked idea, no date, no nagging */
  someday?: boolean
  /** T10: hidden from the Stuck list until this date (YYYY-MM-DD) */
  stuckOkUntil?: string
}

export interface Attachment {
  id: string
  name: string
  type: string
  size: number
  addedAt: string
  /** attached while offline: the file is still on this device and uploads when the connection returns */
  pending?: boolean
}

export type RepeatKind = 'none' | 'daily' | 'weekly' | 'weekdays' | 'weekends'

export interface Plan {
  id: string
  name: string
  startDate: string
  /** restart the plan when it ends */
  loop: boolean
  /** length of one round in days, for looping */
  cycleDays: number
  /** row-level repeats switched on */
  repeatsOn: boolean
  paused: boolean
  createdAt: string
  areaId?: string
}

export interface Reading {
  id: string
  date: string
  value: number
  reset?: boolean
}

export interface Asset {
  id: string
  name: string
  type: AssetType
  categoryId?: string
  make?: string
  model?: string
  identifier?: string
  purchaseDate?: string
  purchasePrice?: number
  /** what it is worth now, if you know */
  currentValue?: number
  valueAsOf?: string
  /** keep the value fixed instead of estimating a drop with age */
  noDepreciation?: boolean
  warrantyUntil?: string
  meterUnit?: MeterUnit
  readings: Reading[]
  notes?: string
  createdAt: string
}

export interface ServiceRecord {
  id: string
  date: string
  reading?: number
  cost?: number
  provider?: string
  notes?: string
}

export interface Schedule {
  id: string
  assetId: string
  title: string
  timeEvery?: number
  timeUnit?: Unit
  meterEvery?: number
  baselineDate: string
  baselineReading?: number
  reminderDays: number
  /** remind when this many meter units remain */
  reminderUnits?: number
  snoozedUntil?: string
  records: ServiceRecord[]
}

export interface Payment {
  id: string
  date: string
  amount: number
}

export interface Subscription {
  id: string
  name: string
  amount: number
  cycleEvery: number
  cycleUnit: Unit
  nextRenewal: string
  anchorDay?: number
  trialEnds?: string
  status: SubStatus
  categoryId?: string
  paymentLabel?: string
  notes?: string
  reminders: number[]
  snoozedUntil?: string
  cancelledAt?: string
  /** paid automatically: the renewal is recorded as paid on its date */
  autopay?: boolean
  payments: Payment[]
  createdAt: string
}

export type IncomeType = 'salary' | 'business' | 'freelance' | 'rent' | 'interest' | 'other'

export interface IncomeSource {
  id: string
  name: string
  type: IncomeType
  amount: number
  /** repeating income (salary): every N units, next expected date */
  every?: number
  unit?: Unit
  nextDate?: string
  anchorDay?: number
  active: boolean
  receipts: Payment[]
  notes?: string
  snoozedUntil?: string
  createdAt: string
}

/** Money that came in but is not earnings: a gift, a refund, cashback, money from family, an office reimbursement. Kept apart from income. */
export type ReceivedKind = 'gift' | 'family' | 'refund' | 'cashback' | 'reimbursed' | 'other'
export interface ReceivedMoney {
  id: string
  date: string
  amount: number
  kind: ReceivedKind
  /** who it came from, e.g. Amma, Amazon, office */
  from?: string
  note?: string
  createdAt: string
}

export interface ManualExpense {
  id: string
  date: string
  amount: number
  categoryId?: string
  note?: string
}

export type BudgetPeriod = 'week' | 'month' | 'quarter' | 'year' | 'custom'

export interface Budget {
  id: string
  name: string
  /** undefined = all spending */
  categoryId?: string
  amount: number
  period: BudgetPeriod
  start?: string
  end?: string
  /** share of the amount (0.5 to 0.95) at which to warn; default 0.8 */
  warnAt?: number
  rollover?: boolean
  createdAt: string
}

export interface AppNotification {
  id: string
  key: string
  ref: ItemRef
  title: string
  body: string
  createdAt: string
  read: boolean
  snoozedUntil?: string
}

export type ItemKind = 'task' | 'maintenance' | 'subscription' | 'warranty' | 'income' | 'budget' | 'renewal' | 'goal' | 'account' | 'backup'
export interface ItemRef {
  kind: ItemKind
  id: string
}

export interface Settings {
  currency: string
  taskReminders: number[]
  subReminders: number[]
  dismissedWarranty: string[]
  onboarded: boolean
  lastBackup?: string
  /** default length used for clash checks when a timed task has no duration */
  defaultDurationMin?: number
  /** IANA time zone of the user's device, used by the server to send reminders on time */
  timezone?: string
  /** morning brief time 'HH:mm', '' = off */
  briefMorning?: string
  /** evening "what's left" nudge time 'HH:mm', '' = off */
  briefEvening?: string
  /** minutes before a timed task to send its reminder */
  leadMin?: number
  /** auto-schedule: working window and gap between tasks */
  workStart?: string
  workEnd?: string
  workDays?: number[]
  gapMin?: number
  /** focus timer lengths in minutes */
  focusMin?: number
  shortBreakMin?: number
  longBreakMin?: number
  guideDone?: boolean
  guideStep?: number
  areas?: string[]
  voiceLang?: string
  briefMoney?: boolean
  lastExport?: string
  backupEvery?: number
  netWorthDepreciation?: boolean
  /** T9: days between the real deadline and the date you aim to finish (default 2) */
  bufferDays?: number
  /** T5: let Auto-plan stretch lengths by how long tasks really take */
  estimatePad?: boolean
  /** L3: one-line nudge for an area with no activity (default on) */
  areaNudge?: boolean
  /** A3: push on the 1st with last month's report (default on) */
  monthReport?: boolean
  /** L1: old categories were mapped to areas once */
  areasMapped?: boolean
  /** T6: ids of starter templates the user deleted */
  hiddenStarters?: string[]
}

export interface Habit {
  id: string
  name: string
  color: string
  /** weekdays it is planned on (0 = Sunday); empty or missing = every day */
  days?: number[]
  /** times per day to count as done (e.g. 8 glasses of water) */
  target: number
  /** optional time of day 'HH:mm'; timed habits show on the calendar and count as busy time */
  time?: string
  /** length in minutes for timed habits (default 30) */
  durationMin?: number
  /** date -> count done that day */
  log: Record<string, number>
  goalId?: string
  areaId?: string
  archived?: boolean
  createdAt: string
}

export interface FocusSession {
  id: string
  taskId?: string
  title: string
  categoryId?: string
  /** ISO time it started */
  start: string
  minutes: number
  /** ran to the end (false = stopped early) */
  completed: boolean
  areaId?: string
}

export interface SavingsGoal {
  id: string
  name: string
  target: number
  targetDate?: string
  color: string
  /** deposits (negative = withdrawal) */
  deposits: Payment[]
  /** linked bank account, so net worth does not count it twice */
  accountId?: string
  createdAt: string
}

/** Someone you lend to or borrow from. Balance > 0: they owe you; < 0: you owe them. */
export interface MoneyPerson {
  id: string
  name: string
  /** when they said they would pay back */
  dueDate?: string
  note?: string
  entries: PersonEntry[]
  createdAt: string
}

/** lent: you gave them money; repaid: they paid you back; borrowed: they gave you money; paid: you paid them back */
export type PersonEntryKind = 'lent' | 'repaid' | 'borrowed' | 'paid'

export interface PersonEntry {
  id: string
  date: string
  kind: PersonEntryKind
  amount: number
  note?: string
  /** set when the entry came from settling a group */
  groupId?: string
}

/** A shared-expense group, e.g. "Ooty trip". Member 'me' is always you. */
export interface ExpenseGroup {
  id: string
  name: string
  members: GroupMember[]
  expenses: GroupExpense[]
  /** count your share of each expense in your spending (reports, budgets) */
  countMyShare: boolean
  categoryId?: string
  archived?: boolean
  createdAt: string
}

export interface GroupMember {
  id: string
  name: string
}

export interface GroupExpense {
  id: string
  date: string
  title: string
  amount: number
  /** member id who paid */
  paidBy: string
  /** expense: split among members; settle: paidBy paid `to` back */
  kind: 'expense' | 'settle'
  /** equal split among these members (expense) */
  among?: string[]
  /** exact amounts per member instead of an equal split */
  shares?: Record<string, number>
  /** settle: who received the money */
  to?: string
}

export type TradeMarket = 'stocks' | 'fno' | 'crypto' | 'forex' | 'commodity' | 'mf' | 'other'

export interface Trade {
  id: string
  symbol: string
  market: TradeMarket
  /** long = buy first, short = sell first */
  side: 'long' | 'short'
  qty: number
  entryPrice: number
  entryDate: string
  exitPrice?: number
  exitDate?: string
  /** brokerage, taxes and other charges for the whole trade */
  fees?: number
  /** latest price you entered for an open trade */
  lastPrice?: number
  strategy?: string
  notes?: string
  createdAt: string
}

export interface WeekReview {
  /** Monday of the week, 'YYYY-MM-DD' */
  id: string
  notes: string
}

export interface State {
  version: 1
  categories: Category[]
  tasks: Task[]
  assets: Asset[]
  schedules: Schedule[]
  subscriptions: Subscription[]
  incomes: IncomeSource[]
  manualExpenses: ManualExpense[]
  received: ReceivedMoney[]
  budgets: Budget[]
  plans: Plan[]
  habits: Habit[]
  focusSessions: FocusSession[]
  savingsGoals: SavingsGoal[]
  people: MoneyPerson[]
  groups: ExpenseGroup[]
  trades: Trade[]
  reviews: WeekReview[]
  notifications: AppNotification[]
  renewals: Renewal[]
  accounts: Account[]
  netWorthSnaps: NetWorthSnap[]
  goals: Goal[]
  lifeAreas: LifeArea[]
  templates: TaskTemplate[]
  settings: Settings
}

export type RenewalKind = 'insurance' | 'health' | 'warranty' | 'licence' | 'rc' | 'puc' | 'passport' | 'amc' | 'fastag' | 'rental' | 'document' | 'other'
export interface RenewalRecord { id: string; date: string; expires: string; cost?: number }
export interface Renewal { id: string; title: string; kind: RenewalKind; assetId?: string; provider?: string; number?: string; expires: string; cost?: number; reminders: number[]; every?: number; unit?: Unit; history: RenewalRecord[]; attachments?: Attachment[]; notes?: string; snoozedUntil?: string; notRenewing?: boolean; createdAt: string }
export type AccountKind = 'bank' | 'cash' | 'fd' | 'ppf' | 'gold' | 'loan' | 'card' | 'other'
export interface Account { id: string; name: string; kind: AccountKind; balance: number; asOf: string; liability: boolean; archived?: boolean; createdAt: string }
export interface NetWorthSnap { id: string /* 'YYYY-MM' */; date: string; total: number; assets: number; liabilities: number; parts: Record<string, number>; manual?: boolean }
export interface Goal { id: string; name: string; color: string; targetDate?: string; savingsGoalId?: string; note?: string; done?: boolean; doneAt?: string; areaId?: string; createdAt: string }
