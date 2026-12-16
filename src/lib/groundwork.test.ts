import { describe, expect, it } from 'vitest'
import { allItems, generateNotifications, renewalStatus } from './engine.js'
import { emptyState, normalize } from './state.js'
import type { Asset, Renewal, State } from './types.js'

const asset = (over: Partial<Asset> = {}): Asset => ({ id: 'a1', name: 'Fridge', type: 'appliance', warrantyUntil: '2026-06-30', ...over }) as Asset
const ren = (over: Partial<Renewal> = {}): Renewal => ({ id: 'r1', title: 'Car insurance', kind: 'insurance', expires: '2026-03-31', reminders: [30, 7, 1], history: [], createdAt: '2026-01-01', ...over })
const stateWith = (over: Partial<State>): State => ({ ...emptyState(), ...over })

describe('normalize', () => {
  it('fills missing and null lists', () => {
    const n = normalize({ renewals: null, goals: undefined, tasks: null } as unknown as Partial<State>)
    for (const k of ['renewals', 'accounts', 'netWorthSnaps', 'goals', 'tasks'] as const) expect(n[k]).toEqual([])
  })

  it('migrates warranties once, marks dismissed ones, and is pure and repeatable', () => {
    const input = stateWith({
      assets: [asset(), asset({ id: 'a2', name: 'TV', warrantyUntil: '2026-08-01' }), asset({ id: 'a3', warrantyUntil: undefined })],
    })
    input.settings.dismissedWarranty = ['a2']
    const frozen = JSON.stringify(input)
    const once = normalize({ ...input, createdAt: undefined } as Partial<State>)
    expect(JSON.stringify(input)).toBe(frozen)
    expect(once.renewals.map((r) => r.id)).toEqual(['warranty-a1', 'warranty-a2'])
    expect(once.renewals[0]).toMatchObject({ title: 'Fridge warranty', kind: 'warranty', assetId: 'a1', expires: '2026-06-30', reminders: [30, 7, 1] })
    expect(once.renewals[0].notRenewing).toBeUndefined()
    expect(once.renewals[1].notRenewing).toBe(true)
    expect(once.assets[0].warrantyUntil).toBe('2026-06-30')
    expect(normalize(once)).toEqual(once)
  })

  it('does not replace an existing warranty renewal', () => {
    const own = ren({ id: 'warranty-a1', title: 'Edited' })
    const n = normalize(stateWith({ assets: [asset()], renewals: [own] }))
    expect(n.renewals).toEqual([own])
  })
})

describe('renewal notifications', () => {
  const st = stateWith({ renewals: [ren()] })

  it('fires at 30, 7 and 1 days, once per key', () => {
    let s = st
    const run = (ref: string) => {
      const f = generateNotifications(s, ref, `${ref}T08:00:00.000Z`)
      s = { ...s, notifications: [...s.notifications, ...f] }
      return f
    }
    expect(run('2026-02-28')).toHaveLength(0)
    const a = run('2026-03-01')
    expect(a.map((n) => n.key)).toEqual(['ren:r1:2026-03-31:30'])
    expect(a[0].ref).toEqual({ kind: 'renewal', id: 'r1' })
    expect(a[0].title).toBe('Car insurance expires in 30 days')
    expect(run('2026-03-01')).toHaveLength(0)
    expect(run('2026-03-24').map((n) => n.key)).toEqual(['ren:r1:2026-03-31:7'])
    expect(run('2026-03-30').map((n) => n.key)).toEqual(['ren:r1:2026-03-31:1'])
  })

  it('stays quiet for renewals that are not being renewed or are snoozed', () => {
    expect(generateNotifications(stateWith({ renewals: [ren({ notRenewing: true })] }), '2026-03-30')).toEqual([])
    expect(generateNotifications(stateWith({ renewals: [ren({ snoozedUntil: '2026-04-05' })] }), '2026-03-30')).toEqual([])
  })

  it('does not also fire the old asset warranty alert', () => {
    const a = asset({ warrantyUntil: '2026-03-31' })
    const old = generateNotifications(stateWith({ assets: [a] }), '2026-03-25')
    expect(old.map((n) => n.ref.kind)).toEqual(['warranty'])
    const migrated = normalize(stateWith({ assets: [a] }))
    const ns = generateNotifications(migrated, '2026-03-25')
    expect(ns.map((n) => n.ref.kind)).toEqual(['renewal'])
    expect(allItems(migrated, '2026-03-25').map((i) => i.kind)).toEqual(['renewal'])
  })

  it('says expires today and expired', () => {
    expect(generateNotifications(st, '2026-03-31')[0].title).toBe('Car insurance expires today')
    expect(generateNotifications(st, '2026-04-02')[0].title).toBe('Car insurance expired')
  })
})

describe('renewalStatus', () => {
  const r = { expires: '2026-03-31', reminders: [30, 7, 1] }
  it('reports days and state', () => {
    expect(renewalStatus(r, '2026-01-01')).toEqual({ days: 89, state: 'ok' })
    expect(renewalStatus(r, '2026-03-01')).toEqual({ days: 30, state: 'soon' })
    expect(renewalStatus(r, '2026-03-31')).toEqual({ days: 0, state: 'soon' })
    expect(renewalStatus(r, '2026-04-02')).toEqual({ days: -2, state: 'expired' })
  })
})
