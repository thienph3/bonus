// @vitest-environment node
/**
 * Tests for buildIssueRows. See plan.md #2 (Test strategy: issues export).
 */
import { vi, describe, it, expect, beforeAll } from 'vitest'
vi.mock('read-excel-file/web-worker', async () => import('read-excel-file/node'))
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { readWorkbook } from '../excel/read'
import { profileData } from './profile'
import { buildIssueRows } from './issues'
import type { ImportData, MainRow, Level, BonusRate } from './types'

const baseRow = (): MainRow => ({
  sourceRow: 1, idx: null, documentDate: null, documentNumber: 'D1', description: null,
  correspondingAccount: null, increase: 1000, decrease: null, adjustIncrease: null, adjustDecrease: null,
  endAmount: null, seasonalCode: 'SC1', paymentPeriod: 30, customerCode: 'C1', customerName: null,
  branch: 'B01', code: null, salesMethod: 'SM1',
})
const baseLevel = (): Level => ({
  seasonalCode: 'SC1', salesMethod: 'SM1', paymentPeriod: 0,
  paymentPeriod1: 30, paymentPeriod2: 60, paymentPeriod3: 90,
  paymentDueDate1: null, paymentDueDate2: null, paymentDueDate3: null,
})
const makeData = (rows: MainRow[], levels: Level[] = [baseLevel()], rates: BonusRate[] = []): ImportData =>
  ({ mainRows: rows, levels, holidays: [], skipped: { main: 0, levels: 0 }, rates })

describe('buildIssueRows — missing required fields', () => {
  it('emits one issue per missing field, with correct field names', () => {
    const row: MainRow = { ...baseRow(), documentNumber: null, paymentPeriod: null, seasonalCode: '', salesMethod: '' }
    const issues = buildIssueRows(makeData([row]))
    const fields = issues.filter(i => i.problem === 'Thiếu trường bắt buộc').map(i => i.field)
    expect(fields).toContain('document_number')
    expect(fields).toContain('payment_period')
    expect(fields).toContain('seasonal_code')
    expect(fields).toContain('sales_method')
  })
  it('no issue emitted for complete rows', () => {
    const issues = buildIssueRows(makeData([baseRow()]))
    expect(issues.filter(i => i.problem === 'Thiếu trường bắt buộc')).toHaveLength(0)
  })
})

describe('buildIssueRows — no level issues', () => {
  it('emits no-level issue for (sc, sm) pair with no config', () => {
    const row: MainRow = { ...baseRow(), seasonalCode: 'NOLEVEL', salesMethod: 'SM1' }
    const issues = buildIssueRows(makeData([row]))
    expect(issues.some(i => i.problem === 'Không có cấu hình cấp độ cho cặp này')).toBe(true)
  })
  it('emits below-period issue when pair exists but period is too low', () => {
    const row: MainRow = { ...baseRow(), paymentPeriod: 5 }
    const level = { ...baseLevel(), paymentPeriod: 10 }
    const issues = buildIssueRows(makeData([row], [level]))
    expect(issues.some(i => i.problem === 'Kỳ hạn thấp hơn mọi cấp độ')).toBe(true)
  })
  it('skips rows with missing required fields (they already have missing-field issues)', () => {
    const row: MainRow = { ...baseRow(), documentNumber: null, seasonalCode: 'NOLEVEL' }
    const issues = buildIssueRows(makeData([row]))
    expect(issues.filter(i => i.problem === 'Không có cấu hình cấp độ cho cặp này')).toHaveLength(0)
  })
})

describe('buildIssueRows — look-alike spellings', () => {
  it('emits look-alike issue for non-canonical seasonal code spellings', () => {
    const rows = [baseRow(), { ...baseRow(), sourceRow: 2, seasonalCode: 'sc1' }]  // 'SC1' is canonical (count 1 each, first is canonical)
    const issues = buildIssueRows(makeData(rows))
    const lookAlikeIssues = issues.filter(i => i.problem.startsWith('Cách viết giống:'))
    expect(lookAlikeIssues.length).toBeGreaterThanOrEqual(1)
  })
  it('the problem message contains the canonical spelling suggestion', () => {
    const rows = ['SC1', 'sc1', 'SC1'].map((sc, i) => ({ ...baseRow(), sourceRow: i + 1, seasonalCode: sc }))
    const issues = buildIssueRows(makeData(rows))
    const lookAlikeIssues = issues.filter(i => i.field === 'seasonal_code' && i.problem.startsWith('Cách viết giống:'))
    expect(lookAlikeIssues.length).toBeGreaterThan(0)
    expect(lookAlikeIssues[0].problem).toContain('"SC1"')  // canonical is most frequent
  })
})

describe('buildIssueRows — no discount rate', () => {
  it('emits no-rate issue when rates are present but (sc,sm) has no match', () => {
    const rates: BonusRate[] = [{ seasonalCode: 'OTHER', salesMethod: 'SM1', rate1: 1, rate2: 0.5, rate3: 0.2 }]
    const issues = buildIssueRows(makeData([baseRow()], [baseLevel()], rates))
    expect(issues.some(i => i.problem === 'Không có tỷ lệ % chiết khấu')).toBe(true)
  })
  it('emits no no-rate issue when rates is empty', () => {
    const issues = buildIssueRows(makeData([baseRow()]))
    expect(issues.some(i => i.problem === 'Không có tỷ lệ % chiết khấu')).toBe(false)
  })
  it('emits no no-rate issue when (sc,sm) matches a rate', () => {
    const rates: BonusRate[] = [{ seasonalCode: '*', salesMethod: '*', rate1: 1, rate2: 0.5, rate3: 0.2 }]
    const issues = buildIssueRows(makeData([baseRow()], [baseLevel()], rates))
    expect(issues.some(i => i.problem === 'Không có tỷ lệ % chiết khấu')).toBe(false)
  })
})

describe('buildIssueRows — real file', () => {
  let importData: ImportData

  beforeAll(async () => {
    importData = await readWorkbook(new Uint8Array(readFileSync(join(process.cwd(), 'data', 'input.xlsx'))), 'input.xlsx')
  }, 120_000)

  it('issues count matches overview numbers', () => {
    const issues = buildIssueRows(importData)
    const profile = profileData(importData)
    // Missing doc number issues should equal emptyCounts.documentNumber
    const missingDocIssues = issues.filter(i => i.field === 'document_number' && i.problem === 'Thiếu trường bắt buộc')
    expect(missingDocIssues.length).toBe(profile.emptyCounts.documentNumber)
    // Missing payment period issues should equal emptyCounts.paymentPeriod
    const missingPpIssues = issues.filter(i => i.field === 'payment_period' && i.problem === 'Thiếu trường bắt buộc')
    expect(missingPpIssues.length).toBe(profile.emptyCounts.paymentPeriod)
    // No-level + below-period rows should equal overview level coverage totals
    const noLevelIssues = issues.filter(i => i.problem === 'Không có cấu hình cấp độ cho cặp này')
    const noLevelRows = profile.levelCoverage.pairsWithNoLevel.reduce((s, p) => s + p.rowCount, 0)
    expect(noLevelIssues.length).toBe(noLevelRows)
    expect(issues.length).toBeGreaterThanOrEqual(0)
    // Source row numbers should be positive
    for (const issue of issues) expect(issue.sourceRow).toBeGreaterThan(0)
  })
})
