// @vitest-environment node
/**
 * The downloadable template (public/template.xlsx) must be accepted as-is: it is the onboarding path.
 * Issue: .kiro/issues/2026-12-06-template-data-sheet/.
 */
import { vi, describe, it, expect } from 'vitest'
vi.mock('read-excel-file/web-worker', async () => import('read-excel-file/node'))

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { readWorkbook } from '../src/excel/read'
import { runPipeline } from '../src/core/pipeline'

const bytes = () => new Uint8Array(readFileSync(join(process.cwd(), 'public', 'template.xlsx')))

describe('public/template.xlsx', () => {
  it('parses every sheet the app reads', async () => {
    const data = await readWorkbook(bytes(), 'template.xlsx')
    expect(data.mainRows.length).toBeGreaterThan(0)
    expect(data.skipped.main).toBe(0)
    expect(data.levels.length).toBeGreaterThan(0)
    expect(data.holidays.length).toBeGreaterThan(0)
    expect(data.rates).toEqual([{ seasonalCode: '*', salesMethod: '*', rate1: 1, rate2: 0.5, rate3: 0.2 }])
    expect(data.ratesWarnings ?? []).toEqual([])
  })

  it('maps columns A-Q correctly (no shifted fields)', async () => {
    const { mainRows } = await readWorkbook(bytes(), 'template.xlsx')
    for (const r of mainRows) {
      expect(r.customerCode).toMatch(/^KH/)
      expect(r.seasonalCode).not.toBe('')
      expect(r.salesMethod).not.toBe('')
      expect(r.documentDate).not.toBeNull()
      expect(r.endAmount).not.toBeNull()
    }
    const first = mainRows.find((r) => r.documentNumber === 'CT/01')
    expect(first).toMatchObject({ increase: 157000000, paymentPeriod: 30, endAmount: 157000000, customerName: 'Công ty mẫu A' })
    expect(mainRows[mainRows.length - 1].endAmount).toBe(0)
  })

  it('data/template.xlsx is the same file as the served template', () => {
    expect(readFileSync(join(process.cwd(), 'data', 'template.xlsx')).equals(readFileSync(join(process.cwd(), 'public', 'template.xlsx')))).toBe(true)
  })

  it('calculates without validation rejections and yields some bonus', async () => {
    const res = runPipeline(await readWorkbook(bytes(), 'template.xlsx'))
    expect(res.rows.length).toBeGreaterThan(0)
    expect(res.warnings.invalid).toBe(0)
    expect(res.warnings.openingBalance).toBe(1)
    expect(res.summary.some((s) => (s.finalTotal ?? 0) > 0)).toBe(true)
  })
})
