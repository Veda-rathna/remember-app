import type { Unit } from './dates'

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
}

export interface Completion {
  id: string
  dueDate: string
  doneDate: string
  cost?: number
  notes?: string
  skipped?: boolean
  missed?: number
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

export type ItemKind = 'task' | 'maintenance' | 'subscription' | 'warranty' | 'income' | 'budget'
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
  budgets: Budget[]
  notifications: AppNotification[]
  settings: Settings
}
