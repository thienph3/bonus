/**
 * useWorker hook tests: two-step protocol (startParse/startCalculate/onParsed/onDone),
 * onerror, onmessageerror, arrayBuffer failure, export_done/export_error,
 * export before any run (lazy worker creation), deriveExportPeriod, workerRef reset.
 */
import { renderHook, act } from '@testing-library/react'
import { vi, describe, it, expect, beforeEach } from 'vitest'
import { useWorker, deriveExportPeriod, type WorkerCallbacks } from './useWorker'
import type { PreviewData } from '../types'
import type { PipelineRow } from '../../core/pipeline'
import type { DataProfile } from '../../core/profile'

class FakeWorker {
  static instance: FakeWorker | null = null
  onmessage: ((evt: MessageEvent) => void) | null = null
  onerror: ((evt: ErrorEvent) => void) | null = null
  onmessageerror: ((evt: MessageEvent) => void) | null = null
  postMessage = vi.fn()
  terminate = vi.fn()
  constructor() { FakeWorker.instance = this }
}
vi.stubGlobal('Worker', FakeWorker)

function makeCb(): WorkerCallbacks {
  return { onProgress: vi.fn(), onParsed: vi.fn(), onDone: vi.fn(), onError: vi.fn(), onExportDone: vi.fn(), onExportError: vi.fn() }
}

function emptyPreview(period = '2024-01'): PreviewData {
  return {
    result: { rows: [], matchingDetails: [],
      totals: { totalBonus: 0, pushed: 0, consumed: 0, remaining: 0, recon: true },
      warnings: { invalid: 0, openingBalance: 0, invalidReasons: [], duplicateDocNumbers: 0, duplicateDocs: [], skipped: { main: 0, levels: 0 } },
      summary: [], validationMessage: '' },
    period,
  }
}

const fakeProfile: DataProfile = {
  rowCount: 5, distinctCustomers: 2, distinctBranches: 1,
  dateRange: { min: null, max: null }, totalIncrease: 0, totalDecrease: 0,
  fields: { seasonalCode: { values: [], more: 0, moreRows: 0 }, salesMethod: { values: [], more: 0, moreRows: 0 }, branch: { values: [], more: 0, moreRows: 0 }, correspondingAccount: { values: [], more: 0, moreRows: 0 }, paymentPeriod: { values: [], more: 0, moreRows: 0 } },
  emptyCounts: { documentNumber: 0, documentDate: 0, paymentPeriod: 0, seasonalCode: 0, salesMethod: 0, customerCode: 0, branch: 0 },
  lookAlikes: { seasonalCode: { groups: [], more: 0 }, salesMethod: { groups: [], more: 0 }, branch: { groups: [], more: 0 }, correspondingAccount: { groups: [], more: 0 }, paymentPeriod: { groups: [], more: 0 } },
  levelCoverage: { pairsWithNoLevel: [], pairsWithNoLevelMore: 0, belowPeriodRows: [], belowPeriodRowsMore: 0 },
  levelConfigSummary: { rowCount: 0, seasonalCodes: [], seasonalCodesMore: 0 },
  holidaySummary: { count: 0, dateRange: { min: null, max: null } },
}

describe('useWorker', () => {
  beforeEach(() => { FakeWorker.instance = null; vi.clearAllMocks() })

  it('onerror → onError called with generic message', () => {
    const cb = makeCb()
    const { result } = renderHook(() => useWorker(cb))
    act(() => { result.current.startExport(emptyPreview()) })
    act(() => { FakeWorker.instance!.onerror!(new ErrorEvent('error')) })
    expect(cb.onError).toHaveBeenCalled()
  })

  it('onmessageerror → onError called', () => {
    const cb = makeCb()
    const { result } = renderHook(() => useWorker(cb))
    act(() => { result.current.startExport(emptyPreview()) })
    act(() => { FakeWorker.instance!.onmessageerror!(new MessageEvent('messageerror')) })
    expect(cb.onError).toHaveBeenCalled()
  })

  it('arrayBuffer failure → onError with Vietnamese message', async () => {
    const cb = makeCb()
    const { result } = renderHook(() => useWorker(cb))
    const badFile = { arrayBuffer: vi.fn().mockRejectedValue(new Error('disk error')), name: 'fail.xlsx' } as unknown as File
    await act(async () => { await result.current.startParse(badFile) })
    expect(cb.onError).toHaveBeenCalledWith('Không đọc được tệp. Kiểm tra lại tệp và thử lại.')
  })

  it('startParse sends parse message with fileName', async () => {
    const cb = makeCb()
    const { result } = renderHook(() => useWorker(cb))
    const file = { arrayBuffer: vi.fn().mockResolvedValue(new ArrayBuffer(4)), name: 'data.xlsx' } as unknown as File
    await act(async () => { await result.current.startParse(file) })
    expect(FakeWorker.instance!.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'parse', fileName: 'data.xlsx' }), expect.any(Array))
  })

  it('parsed message → onParsed callback fired', async () => {
    const cb = makeCb()
    const { result } = renderHook(() => useWorker(cb))
    const file = { arrayBuffer: vi.fn().mockResolvedValue(new ArrayBuffer(4)), name: 'data.xlsx' } as unknown as File
    await act(async () => { await result.current.startParse(file) })
    act(() => { FakeWorker.instance!.onmessage!({ data: { type: 'parsed', overview: fakeProfile } } as MessageEvent) })
    expect(cb.onParsed).toHaveBeenCalledWith(fakeProfile)
  })

  it('startCalculate sends calculate message', () => {
    const cb = makeCb()
    const { result } = renderHook(() => useWorker(cb))
    act(() => { result.current.startExport(emptyPreview()) }) // creates worker
    act(() => { result.current.startCalculate() })
    expect(FakeWorker.instance!.postMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'calculate' }))
  })

  it('export_done → onExportDone called; filename is CKTT_<period>.xlsx', () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test')
    vi.spyOn(URL, 'revokeObjectURL').mockReturnValue(undefined)
    const downloads: string[] = []
    const realCreate = document.createElement.bind(document)
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      const el = realCreate(tag) as HTMLElement
      if (tag === 'a') vi.spyOn(el as HTMLAnchorElement, 'click').mockImplementation(() => downloads.push((el as HTMLAnchorElement).download))
      return el
    })
    const cb = makeCb()
    const { result } = renderHook(() => useWorker(cb))
    act(() => { result.current.startExport(emptyPreview('2024-01')) })
    act(() => { FakeWorker.instance!.onmessage!({ data: { type: 'export_done', bytes: new ArrayBuffer(4), period: '2024-01' } } as MessageEvent) })
    expect(cb.onExportDone).toHaveBeenCalled()
    expect(downloads).toContain('CKTT_2024-01.xlsx')
    vi.mocked(document.createElement).mockRestore()
  })

  it('export_error → onExportError called with message', () => {
    const cb = makeCb()
    const { result } = renderHook(() => useWorker(cb))
    act(() => { result.current.startExport(emptyPreview()) })
    act(() => { FakeWorker.instance!.onmessage!({ data: { type: 'export_error', message: 'Build failed' } } as MessageEvent) })
    expect(cb.onExportError).toHaveBeenCalledWith('Build failed')
  })

  it('export before any run: creates worker lazily and sends export message', () => {
    const cb = makeCb()
    const { result } = renderHook(() => useWorker(cb))
    expect(FakeWorker.instance).toBeNull()
    act(() => { result.current.startExport(emptyPreview('2024-02')) })
    expect(FakeWorker.instance).not.toBeNull()
    expect(FakeWorker.instance!.postMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'export', period: '2024-02' }))
  })
})

function toEpochDay(year: number, month: number, day: number): number {
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000)
}

function mkRow(documentDate: number | null): PipelineRow {
  return { id: '', mainDataId: '', originalIdx: 0, sourceRow: 0, type: 1, bonusDecrease: 0, nonBonusDecrease: 0, bonusIncrease: 0, nonBonusIncrease: 0, paymentDueDate: 0, paymentDueDate1: null, paymentDueDate2: null, paymentDueDate3: null, bonus1: 0, bonus2: 0, bonus3: 0, calculateStatus: 'valid', calculateMessage: '', idx: null, customerCode: '', customerName: null, branch: '', seasonalCode: '', documentNumber: null, documentDate, description: null, correspondingAccount: null, increase: null, decrease: null, adjustIncrease: null, adjustDecrease: null, endAmount: null, paymentPeriod: null, code: null, salesMethod: '' }
}
function mkPreview(rows: PipelineRow[], period = ''): PreviewData {
  return { result: { rows, matchingDetails: [], totals: { totalBonus: 0, pushed: 0, consumed: 0, remaining: 0, recon: true }, warnings: { invalid: 0, openingBalance: 0, invalidReasons: [], duplicateDocNumbers: 0, duplicateDocs: [], skipped: { main: 0, levels: 0 } }, summary: [], validationMessage: '' }, period }
}

describe('deriveExportPeriod', () => {
  it('uses data.period when set (saved run)', () => { expect(deriveExportPeriod(mkPreview([], '2024-05'))).toBe('2024-05') })
  it('latest document month among rows — 2024-01 and 2024-03 → 2024-03', () => {
    expect(deriveExportPeriod(mkPreview([mkRow(toEpochDay(2024,1,15)), mkRow(toEpochDay(2024,3,10)), mkRow(null)]))).toBe('2024-03')
  })
  it('month-boundary: last day of 2024-03 → 2024-03; first day of 2024-04 → 2024-04', () => {
    expect(deriveExportPeriod(mkPreview([mkRow(toEpochDay(2024,3,31))]))).toBe('2024-03')
    expect(deriveExportPeriod(mkPreview([mkRow(toEpochDay(2024,4,1))]))).toBe('2024-04')
  })
  it('fallback when no row has a positive documentDate → current UTC month', () => {
    const result = deriveExportPeriod(mkPreview([mkRow(null), mkRow(0)]))
    const now = new Date()
    expect(result).toBe(`${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`)
  })
})

describe('workerRef reset on onerror', () => {
  it('onerror resets workerRef so the next export creates a new Worker', () => {
    const cb = makeCb()
    const { result } = renderHook(() => useWorker(cb))
    act(() => { result.current.startExport(emptyPreview()) })
    const workerA = FakeWorker.instance
    act(() => { workerA!.onerror!(new ErrorEvent('error')) })
    act(() => { result.current.startExport(emptyPreview()) })
    expect(FakeWorker.instance).not.toBe(workerA)
  })
})

describe('startParse race prevention', () => {
  it('second startParse terminates the first worker and creates a new one', async () => {
    const cb = makeCb()
    const { result } = renderHook(() => useWorker(cb))
    const fileA = { arrayBuffer: vi.fn().mockResolvedValue(new ArrayBuffer(4)), name: 'a.xlsx' } as unknown as File
    const fileB = { arrayBuffer: vi.fn().mockResolvedValue(new ArrayBuffer(4)), name: 'b.xlsx' } as unknown as File
    await act(async () => { await result.current.startParse(fileA) })
    const workerA = FakeWorker.instance
    await act(async () => { await result.current.startParse(fileB) })
    expect(workerA!.terminate).toHaveBeenCalled()
    expect(FakeWorker.instance).not.toBe(workerA)
  })

  it('error message with code limit_error fires onError with the message', () => {
    const cb = makeCb()
    const { result } = renderHook(() => useWorker(cb))
    act(() => { result.current.startExport(emptyPreview()) })
    act(() => { FakeWorker.instance!.onmessage!({ data: { type: 'error', code: 'limit_error', message: 'Lỗi giới hạn tệp: row_limit' } } as MessageEvent) })
    expect(cb.onError).toHaveBeenCalledWith('Lỗi giới hạn tệp: row_limit')
  })
})
