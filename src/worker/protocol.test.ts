/**
 * Worker protocol tests: parse → parsed with overview; calculate without parse → no_data;
 * calculate after parse → done; new parse drops old data.
 * Uses vi.hoisted to set globalThis.self before the worker module is loaded.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'
import type { WorkerInMessage } from './messages'
import type { DataProfile } from '../core/profile'
import type { ImportData } from '../core/types'

// --- Must run before the worker module loads. vi.hoisted is the only way. ---
const { fakeSelf, getPosted, clearPosted } = vi.hoisted(() => {
  const posted: unknown[] = []
  const fakeSelf = {
    onmessage: null as ((evt: MessageEvent<WorkerInMessage>) => Promise<void>) | null,
    postMessage(msg: unknown) { posted.push(msg) },
  }
  ;(globalThis as Record<string, unknown>).self = fakeSelf
  return {
    fakeSelf,
    getPosted: () => posted,
    clearPosted: () => { posted.length = 0 },
  }
})

vi.mock('../excel/read', () => ({ readWorkbook: vi.fn() }))
vi.mock('../core/pipeline', () => ({ runPipeline: vi.fn() }))
vi.mock('../core/profile', () => ({ profileData: vi.fn() }))
vi.mock('../excel/write', () => ({ buildExportWorkbook: vi.fn(), pipelineRowToExport: vi.fn() }))
vi.mock('../excel/writeIssues', () => ({ buildIssuesWorkbook: vi.fn() }))
vi.mock('../core/issues', () => ({ buildIssueRows: vi.fn() }))
vi.mock('../core/merge', () => ({ applyMerges: vi.fn((data: unknown) => data) }))
vi.mock('../excel/limits', () => ({
  LimitError: class LimitError extends Error { code: string; constructor(c: string) { super(c); this.code = c } }
}))

// Worker module sets fakeSelf.onmessage
import '../worker/pipeline.worker'
import { readWorkbook } from '../excel/read'
import { runPipeline } from '../core/pipeline'
import { profileData } from '../core/profile'

const mockData: ImportData = { mainRows: [], levels: [], holidays: [], skipped: { main: 0, levels: 0 }, rates: [], ratesWarnings: [] }
const mockProfile: DataProfile = {
  rowCount: 5, distinctCustomers: 2, distinctBranches: 1,
  dateRange: { min: null, max: null }, totalIncrease: 0, totalDecrease: 0,
  fields: { seasonalCode: { values: [], more: 0, moreRows: 0 }, salesMethod: { values: [], more: 0, moreRows: 0 }, branch: { values: [], more: 0, moreRows: 0 }, correspondingAccount: { values: [], more: 0, moreRows: 0 }, paymentPeriod: { values: [], more: 0, moreRows: 0 } },
  emptyCounts: { documentNumber: 0, documentDate: 0, paymentPeriod: 0, seasonalCode: 0, salesMethod: 0, customerCode: 0, branch: 0 },
  lookAlikes: { seasonalCode: { groups: [], more: 0 }, salesMethod: { groups: [], more: 0 }, branch: { groups: [], more: 0 }, correspondingAccount: { groups: [], more: 0 }, paymentPeriod: { groups: [], more: 0 } },
  levelCoverage: { pairsWithNoLevel: [], pairsWithNoLevelMore: 0, belowPeriodRows: [], belowPeriodRowsMore: 0 },
  levelConfigSummary: { rowCount: 0, seasonalCodes: [], seasonalCodesMore: 0 },
  holidaySummary: { count: 0, dateRange: { min: null, max: null } },
  ratesFound: 0, noRateCount: 0, qualityScore: 'green' as const,
}
const mockResult = { rows: [], matchingDetails: [], totals: { totalBonus: 0, pushed: 0, consumed: 0, remaining: 0, recon: true }, warnings: { invalid: 0, openingBalance: 0, invalidReasons: [], duplicateDocNumbers: 0, duplicateDocs: [], skipped: { main: 0, levels: 0 } }, summary: [], validationMessage: '' }

async function fire(msg: WorkerInMessage) {
  await fakeSelf.onmessage!({ data: msg } as MessageEvent<WorkerInMessage>)
}

describe('worker protocol', () => {
  beforeEach(async () => {
    clearPosted()
    vi.mocked(readWorkbook).mockReset()
    vi.mocked(runPipeline).mockReset()
    vi.mocked(profileData).mockReset()
    // Reset storedData to null: fire a failing parse (storedData=null is set before the try block)
    vi.mocked(readWorkbook).mockRejectedValueOnce(new Error('reset'))
    await fire({ type: 'parse', bytes: new ArrayBuffer(1), fileName: '__reset__' })
    clearPosted()
  })

  it('parse → posted "parsed" with overview', async () => {
    vi.mocked(readWorkbook).mockResolvedValue(mockData)
    vi.mocked(profileData).mockReturnValue(mockProfile)
    await fire({ type: 'parse', bytes: new ArrayBuffer(4), fileName: 'test.xlsx' })
    expect(getPosted()).toContainEqual(expect.objectContaining({ type: 'parsed', overview: mockProfile }))
  })

  it('calculate without parse → error with code no_data', async () => {
    await fire({ type: 'calculate' })
    expect(getPosted()).toContainEqual(expect.objectContaining({ type: 'error', code: 'no_data' }))
  })

  it('parse then calculate → "done" with result', async () => {
    vi.mocked(readWorkbook).mockResolvedValue(mockData)
    vi.mocked(profileData).mockReturnValue(mockProfile)
    vi.mocked(runPipeline).mockReturnValue(mockResult)
    await fire({ type: 'parse', bytes: new ArrayBuffer(4), fileName: 'test.xlsx' })
    clearPosted()
    await fire({ type: 'calculate' })
    expect(getPosted()).toContainEqual(expect.objectContaining({ type: 'done', result: mockResult }))
  })

  it('new parse drops old data — calculate uses new data', async () => {
    vi.mocked(readWorkbook).mockResolvedValue(mockData)
    vi.mocked(profileData).mockReturnValue(mockProfile)
    await fire({ type: 'parse', bytes: new ArrayBuffer(4), fileName: 'first.xlsx' })

    const newData: ImportData = { mainRows: [{ sourceRow: 1, idx: null, documentDate: null, documentNumber: 'X', description: null, correspondingAccount: null, increase: null, decrease: null, adjustIncrease: null, adjustDecrease: null, endAmount: null, seasonalCode: 'VV', paymentPeriod: 30, customerCode: 'C1', customerName: null, branch: 'HN', code: null, salesMethod: 'TT' }], levels: [], holidays: [], skipped: { main: 0, levels: 0 }, rates: [], ratesWarnings: [] }
    vi.mocked(readWorkbook).mockResolvedValue(newData)
    await fire({ type: 'parse', bytes: new ArrayBuffer(4), fileName: 'second.xlsx' })

    vi.mocked(runPipeline).mockReturnValue(mockResult)
    await fire({ type: 'calculate' })
    expect(vi.mocked(runPipeline)).toHaveBeenCalledWith(newData, expect.any(Function))
  })

  it('parse failure → error message, no parsed posted', async () => {
    vi.mocked(readWorkbook).mockRejectedValue(new Error('bad file'))
    await fire({ type: 'parse', bytes: new ArrayBuffer(4), fileName: 'bad.xlsx' })
    expect(getPosted()).not.toContainEqual(expect.objectContaining({ type: 'parsed' }))
    expect(getPosted()).toContainEqual(expect.objectContaining({ type: 'error' }))
  })

  it('parse failure with LimitError → error with code limit_error', async () => {
    // LimitError mock has 1-arg constructor (see mock above)
    const { LimitError } = await import('../excel/limits') as unknown as { LimitError: new (code: string) => Error & { code: string } }
    vi.mocked(readWorkbook).mockRejectedValue(new LimitError('row_limit'))
    await fire({ type: 'parse', bytes: new ArrayBuffer(4), fileName: 'big.xlsx' })
    expect(getPosted()).toContainEqual(expect.objectContaining({ type: 'error', code: 'limit_error' }))
  })

  it('failed parse clears storedData — calculate after failed parse → no_data', async () => {
    // First parse succeeds so storedData is set
    vi.mocked(readWorkbook).mockResolvedValue(mockData)
    vi.mocked(profileData).mockReturnValue(mockProfile)
    await fire({ type: 'parse', bytes: new ArrayBuffer(4), fileName: 'good.xlsx' })
    clearPosted()
    // Second parse fails — storedData must be cleared
    vi.mocked(readWorkbook).mockRejectedValue(new Error('bad file'))
    await fire({ type: 'parse', bytes: new ArrayBuffer(4), fileName: 'bad.xlsx' })
    clearPosted()
    // Calculate with no data → no_data error
    await fire({ type: 'calculate' })
    expect(getPosted()).toContainEqual(expect.objectContaining({ type: 'error', code: 'no_data' }))
  })
})
