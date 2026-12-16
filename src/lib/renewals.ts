// Renewals: kinds with default lengths, renewing, and grouping for the list. Pure.
import { addInterval, diffDays, type Unit } from './dates.js'
import { renewalStatus, uid } from './engine.js'
import type { Renewal, RenewalKind } from './types.js'

export interface RenewalKindInfo { label: string; icon: 'shield' | 'file' | 'wrench' | 'bike' | 'card' | 'building' | 'person' | 'plug' | 'box' | 'phone' | 'clock'; every?: number; unit?: Unit }

export const RENEWAL_KINDS: Record<RenewalKind, RenewalKindInfo> = {
  insurance: { label: 'Vehicle insurance', icon: 'shield', every: 1, unit: 'year' },
  health: { label: 'Health insurance', icon: 'shield', every: 1, unit: 'year' },
  warranty: { label: 'Warranty', icon: 'plug' },
  licence: { label: 'Driving licence', icon: 'card', every: 20, unit: 'year' },
  rc: { label: 'RC (registration)', icon: 'bike', every: 15, unit: 'year' },
  puc: { label: 'PUC certificate', icon: 'file', every: 6, unit: 'month' },
  passport: { label: 'Passport', icon: 'person', every: 10, unit: 'year' },
  amc: { label: 'AMC (service contract)', icon: 'wrench', every: 1, unit: 'year' },
  fastag: { label: 'FASTag', icon: 'phone' },
  rental: { label: 'Rental agreement', icon: 'building', every: 11, unit: 'month' },
  document: { label: 'Document', icon: 'file' },
  other: { label: 'Other', icon: 'box' },
}

export const RENEWAL_KIND_LIST = Object.keys(RENEWAL_KINDS) as RenewalKind[]

/** Suggested title for a kind, e.g. "Activa insurance". */
export function suggestTitle(kind: RenewalKind, assetName?: string): string {
  const base = RENEWAL_KINDS[kind].label
  if (!assetName) return base
  const word = { insurance: 'insurance', health: 'health insurance', warranty: 'warranty', puc: 'PUC', amc: 'AMC', rc: 'RC' }[kind as string]
  return `${assetName} ${word ?? base.toLowerCase()}`
}

/** The next expiry after renewing: the given one, or the old one plus the length. */
export function nextExpiry(r: Pick<Renewal, 'expires' | 'every' | 'unit'>): string | undefined {
  return r.every && r.unit ? addInterval(r.expires, r.every, r.unit) : undefined
}

/** Renew: records the old expiry in history and moves to the new one. Pure. */
export function renew(r: Renewal, o: { date: string; cost?: number; expires?: string }): Renewal {
  const expires = o.expires ?? nextExpiry(r)
  if (!expires) throw new Error('Choose the new expiry date')
  const { snoozedUntil: _s, notRenewing: _n, ...rest } = r
  void _s; void _n
  return { ...rest, expires, ...(o.cost !== undefined ? { cost: o.cost } : {}), history: [{ id: uid(), date: o.date, expires: r.expires, cost: o.cost }, ...r.history] }
}

export interface RenewalGroups { expired: Renewal[]; soon: Renewal[]; later: Renewal[]; notRenewing: Renewal[] }

export function groupRenewals(list: Renewal[], ref: string): RenewalGroups {
  const g: RenewalGroups = { expired: [], soon: [], later: [], notRenewing: [] }
  for (const r of list) {
    if (r.notRenewing) g.notRenewing.push(r)
    else if (diffDays(ref, r.expires) < 0) g.expired.push(r)
    else if (renewalStatus(r, ref).days <= 30) g.soon.push(r)
    else g.later.push(r)
  }
  for (const k of Object.keys(g) as (keyof RenewalGroups)[]) g[k].sort((a, b) => a.expires.localeCompare(b.expires))
  return g
}
