import { describe, expect, it } from 'vitest'
import writeXlsxFile from 'write-excel-file/node'
import readXlsxFile from 'read-excel-file/node'
import { excelSheets } from './exportFiles'
import { sheets } from './exportData'
import { fixture } from './exportFixture'

describe('excel workbook', () => {
  it('writes one sheet per table and reads back', async () => {
    const list = sheets(fixture(), undefined, '2026-12-16')
    const buf = await writeXlsxFile(excelSheets(list, 'INR') as never).toBuffer()
    const back = await readXlsxFile(buf)
    expect(back.map((s) => s.sheet)).toEqual(list.map((s) => s.name))
    back.forEach((s, i) => expect(s.data).toHaveLength(list[i].rows.length + 1))
    const exp = back.find((s) => s.sheet === 'Expenses')!
    // money columns carry the currency symbol in the header, not in the cells
    expect(exp.data[0]).toEqual(['Date', 'Amount (₹)', 'Category', 'Note', 'Source'])
    expect(exp.data[1][0]).toBeInstanceOf(Date)
    expect(typeof exp.data[1][1]).toBe('number')
    expect((exp.data[1][0] as Date).toISOString().slice(0, 10)).toBe(list.find((s) => s.name === 'Expenses')!.rows[0].date)
  })
})

describe('pdf', () => {
  for (const kind of ['month', 'tasks', 'networth'] as const) {
    it(`builds the ${kind} PDF`, async () => {
      const { buildPdf } = await import('./exportFiles')
      const { blob, file } = await buildPdf(fixture(), kind, { month: '2026-12' })
      const bytes = new Uint8Array(await blob.arrayBuffer())
      expect(String.fromCharCode(...bytes.slice(0, 5))).toBe('%PDF-')
      expect(bytes.length).toBeGreaterThan(20_000)
      expect(file).toMatch(/\.pdf$/)
    })
  }
  for (const [period, key] of [['month', '2026-12'], ['year', '2026']] as const) {
    it(`builds the ${period} review PDF`, async () => {
      const { buildPdf } = await import('./exportFiles')
      const { blob, file } = await buildPdf(fixture(), 'insights', { period, key })
      const bytes = new Uint8Array(await blob.arrayBuffer())
      expect(String.fromCharCode(...bytes.slice(0, 5))).toBe('%PDF-')
      expect(bytes.length).toBeGreaterThan(20_000)
      expect(file).toBe(`remember-review-${key}.pdf`)
    })
  }
})
