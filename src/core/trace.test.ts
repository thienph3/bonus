// @vitest-environment node
import { vi, describe, it, expect, beforeAll } from 'vitest'
vi.mock('read-excel-file/web-worker', async () => import('read-excel-file/node'))
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { readWorkbook } from '../excel/read'
import { runPipeline, type PipelineRow, type PipelineResult } from './pipeline'
import { traceCustomer } from './trace'
import { epochDay } from './dates'
import type { ImportData } from './types'

/** Minimal PipelineRow for unit tests. */
function makeRow(overrides: Partial<PipelineRow>): PipelineRow {
  return {
    id: 'r0', mainDataId: 'r0', originalIdx: 0, sourceRow: 1, sortedIdx: 0,
    type: 1, bonusDecrease: 0, nonBonusDecrease: 0, bonusIncrease: 100_000, nonBonusIncrease: 0,
    paymentDueDate: epochDay(2024, 1, 31), paymentDueDate1: epochDay(2024, 1, 15),
    paymentDueDate2: epochDay(2024, 1, 31), paymentDueDate3: epochDay(2024, 2, 28),
    bonus1: 0, bonus2: 0, bonus3: 0, rateKey: null,
    calculateStatus: 'valid', calculateMessage: '',
    idx: null, customerCode: 'C001', customerName: null, branch: 'B01', seasonalCode: 'SC1',
    documentNumber: 'INC001', documentDate: null, description: null, correspondingAccount: null,
    increase: 100_000, decrease: null, adjustIncrease: 100_000, adjustDecrease: null, endAmount: null,
    paymentPeriod: 30, code: null, salesMethod: 'SM1',
    ...overrides,
  }
}

describe('traceCustomer — synthetic', () => {
  it('filters to the requested customer', () => {
    const rows = [makeRow({}), makeRow({ id: 'r1', sortedIdx: 1, customerCode: 'C002', documentNumber: 'INC002' })]
    const t = traceCustomer(rows, 'C001')
    expect(t.customerCode).toBe('C001')
    expect(t.groups.flatMap(g => g.steps)).toHaveLength(1)
  })

  it('assigns incomplete=true when a valid row lacks sortedIdx', () => {
    expect(traceCustomer([makeRow({ sortedIdx: null })], 'C001').incomplete).toBe(true)
  })

  it('separates invalid and opening-balance rows', () => {
    const rows = [
      makeRow({}),
      makeRow({ id: 'r1', sortedIdx: null, calculateStatus: 'invalid', calculateMessage: 'No matching level config', documentNumber: 'INV001', type: -1 }),
      makeRow({ id: 'r2', sortedIdx: null, calculateStatus: 'opening_balance', calculateMessage: 'Số dư đầu kỳ', documentNumber: null, type: -1 }),
    ]
    const t = traceCustomer(rows, 'C001')
    expect(t.invalidRows).toHaveLength(1)
    expect(t.invalidRows[0].message).toBe('No matching level config')
    expect(t.openingBalanceRows).toHaveLength(1)
  })

  it('replays tier 1 bonus correctly', () => {
    const dec = makeRow({ id: 'r0', sortedIdx: 0, type: 0, bonusDecrease: 50_000, bonusIncrease: 0, nonBonusIncrease: 0, documentNumber: 'DEC001', documentDate: epochDay(2024, 1, 10) })
    const inc = makeRow({ id: 'r1', sortedIdx: 1, type: 1, bonusIncrease: 50_000, nonBonusIncrease: 0, documentNumber: 'INC001', documentDate: null })
    const step = traceCustomer([dec, inc], 'C001').groups[0].steps.find(s => s.documentNumber === 'INC001')!
    expect(step.bonus1).toBe(50_000); expect(step.matches[0].tier).toBe('bonus_1')
    expect(step.matches[0].tierReason).toMatch(/mốc 1/)
  })

  it('assigns tier 2 when pay date is after p1 but within p2', () => {
    const dec = makeRow({ id: 'r0', sortedIdx: 0, type: 0, bonusDecrease: 50_000, bonusIncrease: 0, nonBonusIncrease: 0, documentNumber: 'DEC001', documentDate: epochDay(2024, 1, 20) })
    const inc = makeRow({ id: 'r1', sortedIdx: 1, type: 1, bonusIncrease: 50_000, nonBonusIncrease: 0, documentNumber: 'INC001' })
    const m = traceCustomer([dec, inc], 'C001').groups[0].steps.find(s => s.documentNumber === 'INC001')!.matches[0]
    expect(m.tier).toBe('bonus_2'); expect(m.tierReason).toMatch(/mốc 2/)
  })

  it('assigns tier 3 when pay date is after p2 but within p3', () => {
    const dec = makeRow({ id: 'r0', sortedIdx: 0, type: 0, bonusDecrease: 50_000, bonusIncrease: 0, nonBonusIncrease: 0, documentNumber: 'DEC001', documentDate: epochDay(2024, 2, 20) })
    const inc = makeRow({ id: 'r1', sortedIdx: 1, type: 1, bonusIncrease: 50_000, nonBonusIncrease: 0, documentNumber: 'INC001' })
    const m = traceCustomer([dec, inc], 'C001').groups[0].steps.find(s => s.documentNumber === 'INC001')!.matches[0]
    expect(m.tier).toBe('bonus_3'); expect(m.tierReason).toMatch(/mốc 3/)
  })

  it('reports "quá hạn" tier reason when date exceeds all deadlines', () => {
    const dec = makeRow({ id: 'r0', sortedIdx: 0, type: 0, bonusDecrease: 50_000, bonusIncrease: 0, nonBonusIncrease: 0, documentNumber: 'DEC001', documentDate: epochDay(2024, 3, 1) })
    const inc = makeRow({ id: 'r1', sortedIdx: 1, type: 1, bonusIncrease: 50_000, nonBonusIncrease: 0, documentNumber: 'INC001' })
    const step = traceCustomer([dec, inc], 'C001').groups[0].steps.find(s => s.documentNumber === 'INC001')!
    expect(step.bonus1 + step.bonus2 + step.bonus3).toBe(0)
    expect(step.matches[0].tier).toBe('none'); expect(step.matches[0].tierReason).toMatch(/Quá cả 3 hạn/)
  })

  it('reports remaining none reasons: non-bonus increase, null date, non-bonus decrease, no deadline', () => {
    // non-bonus increase → 'Phần không đủ ĐK thưởng'
    const dec0 = makeRow({ id: 'r0', sortedIdx: 0, type: 0, bonusDecrease: 0, nonBonusDecrease: 50_000, bonusIncrease: 0, nonBonusIncrease: 0, documentNumber: 'D0', documentDate: epochDay(2024, 1, 10) })
    const inc0 = makeRow({ id: 'r1', sortedIdx: 1, type: 1, bonusIncrease: 0, nonBonusIncrease: 50_000, documentNumber: 'I0' })
    expect(traceCustomer([dec0, inc0], 'C001').groups[0].steps.find(s => s.documentNumber === 'I0')!.matches[0].tierReason).toMatch(/không đủ ĐK/)
    // bonus decrease with null documentDate → 'Không có ngày thanh toán'
    const decNull = makeRow({ id: 'r0', sortedIdx: 0, type: 0, bonusDecrease: 50_000, bonusIncrease: 0, nonBonusIncrease: 0, documentNumber: 'D1', documentDate: null })
    const inc1 = makeRow({ id: 'r1', sortedIdx: 1, type: 1, bonusIncrease: 50_000, nonBonusIncrease: 0, documentNumber: 'I1' })
    expect(traceCustomer([decNull, inc1], 'C001').groups[0].steps.find(s => s.documentNumber === 'I1')!.matches[0].tierReason).toMatch(/Không có ngày/)
    // nonBonus decrease matched by bonus increase → 'Khoản giảm không phải thưởng'
    const decNonB = makeRow({ id: 'r0', sortedIdx: 0, type: 0, bonusDecrease: 0, nonBonusDecrease: 50_000, bonusIncrease: 0, nonBonusIncrease: 0, documentNumber: 'D2', documentDate: epochDay(2024, 1, 5) })
    const inc2 = makeRow({ id: 'r1', sortedIdx: 1, type: 1, bonusIncrease: 50_000, nonBonusIncrease: 0, documentNumber: 'I2' })
    expect(traceCustomer([decNonB, inc2], 'C001').groups[0].steps.find(s => s.documentNumber === 'I2')!.matches[0].tierReason).toMatch(/Khoản giảm không phải thưởng/)
    // bonus increase with all payment deadlines null → 'Khoản tăng không có hạn'
    const decB = makeRow({ id: 'r0', sortedIdx: 0, type: 0, bonusDecrease: 50_000, bonusIncrease: 0, nonBonusIncrease: 0, documentNumber: 'D3', documentDate: epochDay(2024, 1, 5) })
    const inc3 = makeRow({ id: 'r1', sortedIdx: 1, type: 1, bonusIncrease: 50_000, nonBonusIncrease: 0, documentNumber: 'I3', paymentDueDate1: null, paymentDueDate2: null, paymentDueDate3: null })
    expect(traceCustomer([decB, inc3], 'C001').groups[0].steps.find(s => s.documentNumber === 'I3')!.matches[0].tierReason).toMatch(/Khoản tăng không có hạn/)
  })

  it('partially consumes multiple stack items', () => {
    const d1 = makeRow({ id: 'r0', sortedIdx: 0, type: 0, bonusDecrease: 30_000, bonusIncrease: 0, nonBonusIncrease: 0, documentNumber: 'DEC001', documentDate: epochDay(2024, 1, 5) })
    const d2 = makeRow({ id: 'r1', sortedIdx: 1, type: 0, bonusDecrease: 40_000, bonusIncrease: 0, nonBonusIncrease: 0, documentNumber: 'DEC002', documentDate: epochDay(2024, 1, 5) })
    const inc = makeRow({ id: 'r2', sortedIdx: 2, type: 1, bonusIncrease: 50_000, nonBonusIncrease: 0, documentNumber: 'INC001' })
    const step = traceCustomer([d1, d2, inc], 'C001').groups[0].steps.find(s => s.documentNumber === 'INC001')!
    expect(step.matches.map(m => m.amount)).toEqual([30_000, 20_000])
    expect(step.bonus1).toBe(50_000)
  })

  it('records stackBefore and stackAfter for each step', () => {
    const dec = makeRow({ id: 'r0', sortedIdx: 0, type: 0, bonusDecrease: 50_000, bonusIncrease: 0, nonBonusIncrease: 0, documentNumber: 'DEC001', documentDate: epochDay(2024, 1, 5) })
    const inc = makeRow({ id: 'r1', sortedIdx: 1, type: 1, bonusIncrease: 50_000, nonBonusIncrease: 0, documentNumber: 'INC001' })
    const steps = traceCustomer([dec, inc], 'C001').groups[0].steps
    expect(steps[0].stackBefore).toHaveLength(0); expect(steps[0].stackAfter[0].amount).toBe(50_000)
    expect(steps[1].stackBefore[0].amount).toBe(50_000); expect(steps[1].stackAfter).toHaveLength(0)
  })

  it('orders steps by sortedIdx regardless of input order', () => {
    const rows = [2, 0, 1].map((si, i) => makeRow({ id: `r${i}`, sortedIdx: si, type: 0, bonusDecrease: 100, bonusIncrease: 0, nonBonusIncrease: 0, documentNumber: `D${si}` }))
    const steps = traceCustomer(rows, 'C001').groups[0].steps
    expect(steps.map(s => s.sortedIdx)).toEqual([0, 1, 2])
    expect(steps.map(s => s.documentNumber)).toEqual(['D0', 'D1', 'D2'])
  })

  it('groups by (branch, seasonalCode) and resets stack per group', () => {
    const r1 = makeRow({ id: 'r0', sortedIdx: 0, type: 0, bonusDecrease: 100, bonusIncrease: 0, nonBonusIncrease: 0, documentNumber: 'D1', documentDate: epochDay(2024, 1, 5) })
    const r2 = makeRow({ id: 'r1', sortedIdx: 1, type: 1, bonusIncrease: 100, nonBonusIncrease: 0, documentNumber: 'I1', branch: 'B02', seasonalCode: 'SC2' })
    const step = traceCustomer([r1, r2], 'C001').groups.flatMap(g => g.steps).find(s => s.documentNumber === 'I1')!
    expect(step.matches).toHaveLength(0)
  })
})

// === real-file tests ===

const DATA = join(process.cwd(), 'data')
let pr: PipelineResult
let importData: ImportData

beforeAll(async () => {
  importData = await readWorkbook(new Uint8Array(readFileSync(join(DATA, 'input.xlsx'))), 'input.xlsx')
  pr = runPipeline(importData)
}, 120_000)

describe('traceCustomer — real file', () => {
  it('replayed bonus_1/2/3 and matches equal pipeline for every customer', () => {
    const customers = [...new Set(pr.rows.map(r => r.customerCode))]
    const rowBySource = new Map(pr.rows.map(r => [r.sourceRow, r]))

    // sortedIdx is a permutation of 0..n-1 over valid type 0/1 rows; null elsewhere
    const validSorted = pr.rows.filter(r => r.calculateStatus === 'valid' && r.type > -1)
      .sort((a, b) => (a.sortedIdx ?? -1) - (b.sortedIdx ?? -1))
    expect(validSorted.map(r => r.sortedIdx)).toEqual(validSorted.map((_, i) => i))
    expect(pr.rows.filter(r => !(r.calculateStatus === 'valid' && r.type > -1) && r.sortedIdx != null)).toHaveLength(0)
    expect(pr.totals.totalBonus).toBeGreaterThan(0)

    let totalTraceBonus = 0
    for (const customerCode of customers) {
      const t = traceCustomer(pr.rows, customerCode)
      expect(t.incomplete).toBe(false)

      const steps = t.groups.flatMap(g => g.steps)
      const validForCustomer = pr.rows.filter(r => r.customerCode === customerCode && r.calculateStatus === 'valid' && r.type > -1)
      expect(steps.length).toBe(validForCustomer.length)

      for (const group of t.groups)
        for (let i = 1; i < group.steps.length; i++)
          expect(group.steps[i].sortedIdx).toBeGreaterThan(group.steps[i - 1].sortedIdx)

      for (const step of steps) {
        const pRow = rowBySource.get(step.sourceRow)!
        expect(step.bonus1).toBe(pRow.bonus1); expect(step.bonus2).toBe(pRow.bonus2); expect(step.bonus3).toBe(pRow.bonus3)
        totalTraceBonus += step.bonus1 + step.bonus2 + step.bonus3
      }

      const traceMatches = steps.flatMap(s => s.matches)
      const cIds = new Set(pr.rows.filter(r => r.customerCode === customerCode).map(r => r.id))
      const pMatches = pr.matchingDetails.filter(m => cIds.has(m.resultId))
      expect(traceMatches.length).toBe(pMatches.length)
      for (let i = 0; i < pMatches.length; i++) {
        const pm = pMatches[i], tm = traceMatches[i]
        expect(tm.decreaseDoc).toBe(pm.decreaseDoc); expect(tm.decreaseDate).toBe(pm.decreaseDate)
        expect(tm.amount).toBe(pm.amount); expect(tm.tier).toBe(pm.tier)
      }
    }
    expect(totalTraceBonus).toBe(pr.totals.totalBonus)
  })
})
