// @vitest-environment node
import { vi, describe, it, expect, beforeAll } from 'vitest'
vi.mock('read-excel-file/web-worker', async () => import('read-excel-file/node'))
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { readWorkbook } from '../excel/read'
import { validateAndMap, sortLevelsForMatching, findLevel } from './validate'
import { profileData } from './profile'
import type { ImportData, MainRow, Level } from './types'

const baseRow = (): MainRow => ({
  sourceRow: 1, idx: null, documentDate: 19000, documentNumber: 'D001', description: null,
  correspondingAccount: 'ACC1', increase: 1000, decrease: null, adjustIncrease: null, adjustDecrease: null,
  endAmount: null, seasonalCode: 'SC1', paymentPeriod: 30, customerCode: 'C001', customerName: null,
  branch: 'B01', code: null, salesMethod: 'SM1',
})
const baseLevel = (): Level => ({
  seasonalCode: 'SC1', salesMethod: 'SM1', paymentPeriod: 0,
  paymentPeriod1: 30, paymentPeriod2: 60, paymentPeriod3: 90,
  paymentDueDate1: null, paymentDueDate2: null, paymentDueDate3: null,
})
function makeData(mainRows: MainRow[], levels: Level[] = [baseLevel()], holidays: number[] = []): ImportData {
  return { mainRows, levels, holidays, skipped: { main: 0, levels: 0 } }
}

describe('profileData — synthetic', () => {
  it('counts rows, customers, branches and date range', () => {
    const rows = [baseRow(), { ...baseRow(), sourceRow: 2, customerCode: 'C002', branch: 'B02', documentDate: 18900 }]
    const p = profileData(makeData(rows))
    expect(p.rowCount).toBe(2); expect(p.distinctCustomers).toBe(2); expect(p.distinctBranches).toBe(2)
    expect(p.dateRange).toEqual({ min: 18900, max: 19000 }); expect(p.totalIncrease).toBe(2000)
  })

  it('collects field value counts sorted descending', () => {
    const rows = [baseRow(), { ...baseRow(), sourceRow: 2, salesMethod: 'SM2' }, { ...baseRow(), sourceRow: 3 }]
    const p = profileData(makeData(rows))
    expect(p.fields.salesMethod.values[0]).toEqual({ value: 'SM1', count: 2 })
    expect(p.fields.salesMethod.values[1]).toEqual({ value: 'SM2', count: 1 })
    expect(p.fields.salesMethod.more).toBe(0); expect(p.fields.salesMethod.moreRows).toBe(0)
  })

  it('caps field values at 200 and reports omitted distinct/row counts separately', () => {
    // 210 unique branches with 2 rows each → 200 shown, 10 overflow (count=2 each)
    const rows = Array.from({ length: 210 }, (_, i) => [
      { ...baseRow(), sourceRow: i * 2 + 1, branch: `B${i}` },
      { ...baseRow(), sourceRow: i * 2 + 2, branch: `B${i}` },
    ]).flat()
    const p = profileData(makeData(rows))
    expect(p.fields.branch.values.length).toBe(200)
    expect(p.fields.branch.more).toBe(10)       // 10 omitted distinct values
    expect(p.fields.branch.moreRows).toBe(20)   // 20 omitted rows (10 × 2)
  })

  it('counts empty required fields including documentDate', () => {
    const rows = [{
      ...baseRow(), documentNumber: null, documentDate: null,
      paymentPeriod: null, seasonalCode: '', salesMethod: '', customerCode: '', branch: '',
    }]
    const p = profileData(makeData(rows))
    expect(p.emptyCounts.documentNumber).toBe(1); expect(p.emptyCounts.documentDate).toBe(1)
    expect(p.emptyCounts.paymentPeriod).toBe(1); expect(p.emptyCounts.seasonalCode).toBe(1)
    expect(p.emptyCounts.salesMethod).toBe(1); expect(p.emptyCounts.customerCode).toBe(1)
    expect(p.emptyCounts.branch).toBe(1)
  })

  it('counts whitespace-only values as empty', () => {
    const rows = [{ ...baseRow(), documentNumber: '  ', seasonalCode: '  ', salesMethod: ' ' }]
    const p = profileData(makeData(rows))
    expect(p.emptyCounts.documentNumber).toBe(1)
    expect(p.emptyCounts.seasonalCode).toBe(1)
    expect(p.emptyCounts.salesMethod).toBe(1)
  })

  it('detects look-alike values by case', () => {
    const rows = ['SC1', 'sc1', 'SC1'].map((sc, i) => ({ ...baseRow(), sourceRow: i + 1, seasonalCode: sc }))
    const p = profileData(makeData(rows))
    const group = p.lookAlikes.seasonalCode.groups.find(g => g.normalized === 'sc1')
    expect(group).toBeDefined()
    expect(group!.spellings.some(s => s.value === 'SC1')).toBe(true)
    expect(group!.spellings.some(s => s.value === 'sc1')).toBe(true)
  })

  it('detects look-alike values by inner spaces and surrounding spaces', () => {
    const vals = ['Bán  mặt', 'bán mặt', ' bán mặt']
    const rows = vals.map((sm, i) => ({ ...baseRow(), sourceRow: i + 1, salesMethod: sm }))
    const p = profileData(makeData(rows))
    const group = p.lookAlikes.salesMethod.groups.find(g => g.normalized === 'bán mặt')
    expect(group).toBeDefined()
    expect(group!.spellings.length).toBeGreaterThanOrEqual(2)
  })

  it('level coverage: case-insensitive match excludes the row from noLevel pairs', () => {
    const rows = [{ ...baseRow(), seasonalCode: 'sc1', salesMethod: 'sm1' }]
    const p = profileData(makeData(rows, [baseLevel()]))
    expect(p.levelCoverage.pairsWithNoLevel).toHaveLength(0)
    expect(p.levelCoverage.belowPeriodRows).toHaveLength(0)
  })

  it('level coverage: skips rows with missing documentNumber, null/negative paymentPeriod', () => {
    const badRows = [
      { ...baseRow(), documentNumber: null, seasonalCode: 'NOLEVEL' },
      { ...baseRow(), sourceRow: 2, paymentPeriod: null, seasonalCode: 'NOLEVEL' },
      { ...baseRow(), sourceRow: 3, paymentPeriod: -1, seasonalCode: 'NOLEVEL' },
    ]
    const p = profileData(makeData(badRows))
    expect(p.levelCoverage.pairsWithNoLevel).toHaveLength(0)
  })

  it('level coverage: identifies pairs with no matching level', () => {
    const rows = [{ ...baseRow(), seasonalCode: 'NOLEVEL', salesMethod: 'SM1' }]
    const p = profileData(makeData(rows, [baseLevel()]))
    expect(p.levelCoverage.pairsWithNoLevel).toHaveLength(1)
    expect(p.levelCoverage.pairsWithNoLevel[0].seasonalCode).toBe('NOLEVEL')
  })

  it('level coverage: identifies rows with paymentPeriod below minimum', () => {
    const rows = [{ ...baseRow(), paymentPeriod: 5 }]
    const levels = [{ ...baseLevel(), paymentPeriod: 10 }]
    const p = profileData(makeData(rows, levels))
    expect(p.levelCoverage.belowPeriodRows).toHaveLength(1)
  })

  it('levelConfigSummary counts level rows and unique seasonalCodes', () => {
    const levels = [baseLevel(), { ...baseLevel(), seasonalCode: 'SC2' }]
    const p = profileData(makeData([baseRow()], levels))
    expect(p.levelConfigSummary.rowCount).toBe(2)
    expect(p.levelConfigSummary.seasonalCodes).toContain('SC1')
    expect(p.levelConfigSummary.seasonalCodes).toContain('SC2')
  })

  it('holidaySummary counts holidays and reports date range', () => {
    const p = profileData(makeData([baseRow()], [baseLevel()], [19000, 19010, 19020]))
    expect(p.holidaySummary.count).toBe(3)
    expect(p.holidaySummary.dateRange).toEqual({ min: 19000, max: 19020 })
  })
})

// === real-file: profile no-level rows match validate 'No matching level config' ===

const DATA = join(process.cwd(), 'data')
let importData: ImportData

beforeAll(async () => {
  importData = await readWorkbook(new Uint8Array(readFileSync(join(DATA, 'input.xlsx'))), 'input.xlsx')
}, 120_000)

/** Rows the profile predicts validation will reject for lack of a level, versus what validateAndMap actually rejects. */
function predictedVsValidated(data: ImportData): { predicted: number; validated: number } {
  const lc = profileData(data).levelCoverage
  const sum = (xs: { rowCount: number }[]) => xs.reduce((a, x) => a + x.rowCount, 0)
  const validated = validateAndMap(data.mainRows, data.levels).filter((v) => v.message === 'No matching level config').length
  return { predicted: sum(lc.pairsWithNoLevel) + sum(lc.belowPeriodRows), validated }
}

describe('profileData — level coverage agrees with validateAndMap', () => {
  it('synthetic: no-level pair and below-period rows are predicted exactly, invalid rows ignored', () => {
    const rows: MainRow[] = [
      { ...baseRow(), sourceRow: 1 },                                              // valid, has a level
      { ...baseRow(), sourceRow: 2, seasonalCode: 'sc1', salesMethod: 'sm1' },      // case differs: still matches
      { ...baseRow(), sourceRow: 3, seasonalCode: 'NOLEVEL' },                      // no level for the pair
      { ...baseRow(), sourceRow: 4, seasonalCode: 'NOLEVEL' },
      { ...baseRow(), sourceRow: 5, paymentPeriod: 5 },                             // below every level period
      { ...baseRow(), sourceRow: 6, seasonalCode: 'NOLEVEL', documentNumber: '' },  // invalid for another reason
    ]
    const r = predictedVsValidated(makeData(rows, [{ ...baseLevel(), paymentPeriod: 10 }]))
    expect(r.validated).toBe(3)
    expect(r.predicted).toBe(r.validated)
  })
})

describe('profileData — real file', () => {
  it('real file: predicted no-level rows equal validateAndMap no-level rows', () => {
    const r = predictedVsValidated(importData)
    expect(r.predicted).toBe(r.validated)
  })

  it('runs on real data; findLevel cross-check matches validateAndMap for coverage', () => {
    const p = profileData(importData)
    expect(p.rowCount).toBeGreaterThan(0)

    // Compute no-level source rows via findLevel (same logic as buildLevelCoverage)
    const sorted = sortLevelsForMatching(importData.levels)
    const noLevelSrcSet = new Set<number>()
    for (const r of importData.mainRows) {
      if (!r.documentNumber?.trim() || r.paymentPeriod === null || r.paymentPeriod < 0 ||
          !r.seasonalCode.trim() || !r.salesMethod.trim()) continue
      if (findLevel(r.seasonalCode, r.salesMethod, r.paymentPeriod, sorted) === null)
        noLevelSrcSet.add(r.sourceRow)
    }

    // Cross-check against validateAndMap 'No matching level config' (may be 0 for clean data)
    const validated = validateAndMap(importData.mainRows, importData.levels)
    const validateSet = new Set<number>()
    importData.mainRows.forEach((r, i) => {
      if (validated[i].message === 'No matching level config') validateSet.add(r.sourceRow)
    })
    expect(noLevelSrcSet.size).toBe(validateSet.size)
    for (const sr of validateSet) expect(noLevelSrcSet.has(sr)).toBe(true)
  })
})
