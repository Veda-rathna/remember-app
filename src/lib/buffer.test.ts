import { describe, expect, it } from 'vitest'
import { aimDate, bufferState } from './buffer.js'

const REF = '2026-12-16'
const t = (dueDate?: string, deadline?: string, status: 'active' | 'done' = 'active') => ({ dueDate, deadline, status })

describe('buffer', () => {
  it('aim date is deadline minus buffer, not before today', () => {
    expect(aimDate('2026-12-25T23:59', undefined, REF)).toBe('2026-12-23')
    expect(aimDate('2026-12-25', 5, REF)).toBe('2026-12-20')
    expect(aimDate('2026-12-17', 5, REF)).toBe(REF)
    expect(aimDate('2026-12-25', 0, REF)).toBe('2026-12-25')
  })
  it('bufferState', () => {
    expect(bufferState(t('2026-12-20'), REF)).toBe('ok')
    expect(bufferState(t('2026-12-20', '2026-12-25T23:59'), REF)).toBe('ok')
    expect(bufferState(t('2026-12-14', '2026-12-18T23:59'), REF)).toBe('buffer')
    expect(bufferState(t('2026-12-14', '2026-12-16T09:00'), REF)).toBe('buffer')
    expect(bufferState(t('2026-12-10', '2026-12-15'), REF)).toBe('late')
    expect(bufferState(t('2026-12-14', '2026-12-18', 'done'), REF)).toBe('ok')
  })
})
