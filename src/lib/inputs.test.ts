import { describe, expect, it } from 'vitest'
import { formatDate, formatDuration, formatTime, groupAmount, monthGrid, parseAmountText, parseDateText, parseDurationText, parseTimeText } from './inputs'

describe('parseTimeText', () => {
  it.each([
    ['7', '07:00'], ['7am', '07:00'], ['7 pm', '19:00'], ['7:30', '07:30'], ['730pm', '19:30'], ['1930', '19:30'],
    ['19.30', '19:30'], ['7 30 p', '19:30'], ['12am', '00:00'], ['12 pm', '12:00'], ['noon', '12:00'], ['midnight', '00:00'],
    ['3', '15:00'], ['03', '03:00'], ['0', '00:00'], ['24:00', '00:00'], ['9:05 AM', '09:05'],
  ])('%s -> %s', (a, b) => expect(parseTimeText(a)).toBe(b))
  it.each(['', 'abc', '25', '7:60', '13pm', '7:3'])('rejects %s', (a) => expect(parseTimeText(a)).toBeNull())
  it('formats', () => { expect(formatTime('19:30')).toBe('7:30 PM'); expect(formatTime('00:05')).toBe('12:05 AM'); expect(formatTime('12:00')).toBe('12:00 PM') })
})

describe('parseDurationText', () => {
  it.each([
    ['45', 45], ['45m', 45], ['1h', 60], ['1.5h', 90], ['1h30', 90], ['1h 30m', 90], ['1:30', 90], ['2 hours 15 mins', 135], ['half hour', 30], ['90 min', 90],
  ])('%s -> %s', (a, b) => expect(parseDurationText(a)).toBe(b))
  it.each(['', 'abc', 'h'])('rejects %s', (a) => expect(parseDurationText(a)).toBeNull())
  it('formats', () => { expect(formatDuration(90)).toBe('1 h 30 min'); expect(formatDuration(45)).toBe('45 min'); expect(formatDuration(120)).toBe('2 h') })
})

describe('parseDateText', () => {
  const ref = '2026-12-15' // a Tuesday
  it.each([
    ['today', ref], ['tomorrow', '2026-12-16'], ['yesterday', '2026-12-14'], ['16/12', '2026-12-16'], ['16-12-2026', '2026-12-16'],
    ['16 dec', '2026-12-16'], ['Dec 16', '2026-12-16'], ['2027-01-05', '2027-01-05'], ['5/1', '2027-01-05'], ['1 jan 27', '2027-01-01'],
    ['fri', '2026-12-18'], ['next friday', '2026-12-18'], ['tue', ref], ['next tue', '2026-12-22'], ['in 3 days', '2026-12-18'], ['+2w', '2026-12-29'],
    ['in 1 month', '2027-01-15'], ['20', '2026-12-20'], ['10', '2027-01-10'],
  ])('%s -> %s', (a, b) => expect(parseDateText(a, ref)).toBe(b))
  it('looks back for past fields', () => {
    expect(parseDateText('16/12', ref, true)).toBe('2025-12-16')
    expect(parseDateText('fri', ref, true)).toBe('2026-12-11')
    expect(parseDateText('10', ref, true)).toBe('2026-12-10')
  })
  it.each(['', '31/2', '32/1', 'blah', '2026-13-01'])('rejects %s', (a) => expect(parseDateText(a, ref)).toBeNull())
  it('formats', () => { expect(formatDate('2026-12-16', 2026)).toBe('Wed, 16 Dec'); expect(formatDate('2027-01-01', 2026)).toBe('Fri, 1 Jan 2027') })
  it('month grid starts on Monday', () => { const g = monthGrid(2026, 11); expect(g[0]).toBe('2026-11-30'); expect(g).toHaveLength(42) })
})

describe('parseAmountText', () => {
  it.each([
    ['45000', 45000], ['45,000', 45000], ['45k', 45000], ['1.2 lakh', 120000], ['1.5L', 150000], ['2 cr', 20000000], ['₹ 1,200.50', 1200.5], ['Rs. 500', 500],
  ])('%s -> %s', (a, b) => expect(parseAmountText(a)).toBe(b))
  it('empty and bad', () => { expect(parseAmountText('')).toBeUndefined(); expect(parseAmountText('abc')).toBeNull() })
  it('groups the Indian way', () => expect(groupAmount(4500000)).toBe('45,00,000'))
})
