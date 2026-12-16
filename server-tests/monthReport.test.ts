import { describe, expect, it } from 'vitest'
import { duePushes, monthReportDue } from '../api/_lib/notify'
import { emptyState } from '../src/lib/state'

describe('monthReportDue', () => {
  it('sends on the 1st from the brief time', () => {
    expect(monthReportDue({ briefMorning: '07:30' }, '2026-12-01', 7 * 60 + 30, false)).toBe(true)
    expect(monthReportDue({ briefMorning: '07:30' }, '2026-12-01', 7 * 60 + 29, false)).toBe(false)
  })
  it('uses 09:00 without a brief time', () => {
    expect(monthReportDue({ briefMorning: '' }, '2026-12-01', 8 * 60 + 59, false)).toBe(false)
    expect(monthReportDue({}, '2026-12-01', 9 * 60, false)).toBe(true)
  })
  it('stops after four hours', () => { expect(monthReportDue({}, '2026-12-01', 13 * 60, false)).toBe(false) })
  it('not on other days', () => { expect(monthReportDue({}, '2026-12-02', 9 * 60, false)).toBe(false) })
  it('respects the setting and earlier sends', () => {
    expect(monthReportDue({ monthReport: false }, '2026-12-01', 9 * 60, false)).toBe(false)
    expect(monthReportDue({ monthReport: true }, '2026-12-01', 9 * 60, true)).toBe(false)
  })
})

describe('month report push', () => {
  const st = { ...emptyState(), settings: { ...emptyState().settings, timezone: 'UTC', briefMorning: '' } }
  it('is built once for the previous month and opens Insights', () => {
    const now = new Date('2026-12-01T09:10:00Z')
    const d = duePushes(st, now, new Set()).find((x) => x.key === 'month-report-2026-11')
    expect(d?.title).toBe('Your November in review is ready')
    expect(d?.body).toMatch(/^0 tasks done\. Tap to see more\.$/)
    expect(d?.url).toBe('/?tab=track&focus=insights')
    expect(duePushes(st, now, new Set(['month-report-2026-11'])).some((x) => x.key.startsWith('month-report'))).toBe(false)
  })
})
