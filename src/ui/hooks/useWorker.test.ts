/**
 * useWorker hook tests: onerror, onmessageerror, arrayBuffer failure,
 * export_done → download with CKTT_<period>.xlsx, export_error → message,
 * export before any run (lazy worker creation). Uses a fake Worker class.
 * Also tests deriveExportPeriod (exported helper) and workerRef reset on onerror.
 */
import { renderHook, act } from '@testing-library/react'
import { vi, describe, it, expect, beforeEach } from 'vitest'
import { useWorker, deriveExportPeriod, type WorkerCallbacks } from './useWorker'
import type { PreviewData } from '../types'
import type { PipelineRow } from '../../core/pipeline'

// Controllable fake Worker — exposes handler slots so tests can fire events.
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
  return { onProgress: vi.fn(), onDone: vi.fn(), onError: vi.fn(), onExportDone: vi.fn(), onExportError: vi.fn() }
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

describe('useWorker', () => {
  beforeEach(() => { FakeWorker.instance = null; vi.clearAllMocks() })

  it('onerror → onError called with generic message', () => {
    const cb = makeCb()
    const { result } = renderHook(() => useWorker(cb))
    act(() => { result.current.startExport(emptyPreview()) })
    expect(FakeWorker.instance).not.toBeNull()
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
    await act(async () => { await result.current.startRun(badFile) })
    expect(cb.onError).toHaveBeenCalledWith('Không đọc được tệp. Kiểm tra lại tệp và thử lại.')
  })

  it('export_done → onExportDone called; filename is CKTT_<period>.xlsx', () => {
    // jsdom may not implement URL.createObjectURL — provide a stub
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test')
    vi.spyOn(URL, 'revokeObjectURL').mockReturnValue(undefined)
    const downloads: string[] = []
    const realCreate = document.createElement.bind(document)
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      const el = realCreate(tag) as HTMLElement
      if (tag === 'a') {
        vi.spyOn(el as HTMLAnchorElement, 'click').mockImplementation(
          () => downloads.push((el as HTMLAnchorElement).download))
      }
      return el
    })
    const cb = makeCb()
    const { result } = renderHook(() => useWorker(cb))
    act(() => { result.current.startExport(emptyPreview('2024-01')) })
    act(() => {
      FakeWorker.instance!.onmessage!({ data: { type: 'export_done', bytes: new ArrayBuffer(4), period: '2024-01' } } as MessageEvent)
    })
    expect(cb.onExportDone).toHaveBeenCalled()
    expect(downloads).toContain('CKTT_2024-01.xlsx')
    vi.mocked(document.createElement).mockRestore()
  })

  it('export_error → onExportError called with message', () => {
    const cb = makeCb()
    const { result } = renderHook(() => useWorker(cb))
    act(() => { result.current.startExport(emptyPreview()) })
    act(() => {
      FakeWorker.instance!.onmessage!({ data: { type: 'export_error', message: 'Build failed' } } as MessageEvent)
    })
    expect(cb.onExportError).toHaveBeenCalledWith('Build failed')
  })

  it('export before any run: creates worker lazily and sends export message', () => {
    const cb = makeCb()
    const { result } = renderHook(() => useWorker(cb))
    expect(FakeWorker.instance).toBeNull()
    act(() => { result.current.startExport(emptyPreview('2024-02')) })
    expect(FakeWorker.instance).not.toBeNull()
    expect(FakeWorker.instance!.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'export', period: '2024-02' })
    )
  })
})

// --- helper: epoch-day from UTC calendar date ---
function toEpochDay(year: number, month: number, day: number): number {
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000)
}

function mkRow(documentDate: number | null): PipelineRow {
  return {
    id: '', mainDataId: '', originalIdx: 0, sourceRow: 0, type: 1,
    bonusDecrease: 0, nonBonusDecrease: 0, bonusIncrease: 0, nonBonusIncrease: 0,
    paymentDueDate: 0, paymentDueDate1: null, paymentDueDate2: null, paymentDueDate3: null,
    bonus1: 0, bonus2: 0, bonus3: 0,
    calculateStatus: 'valid', calculateMessage: '',
    idx: null, customerCode: '', customerName: null, branch: '', seasonalCode: '',
    documentNumber: null, documentDate,
    description: null, correspondingAccount: null,
    increase: null, decrease: null, adjustIncrease: null, adjustDecrease: null, endAmount: null,
    paymentPeriod: null, code: null, salesMethod: '',
  }
}

function mkPreview(rows: PipelineRow[], period = ''): PreviewData {
  return {
    result: {
      rows, matchingDetails: [],
      totals: { totalBonus: 0, pushed: 0, consumed: 0, remaining: 0, recon: true },
      warnings: { invalid: 0, openingBalance: 0, invalidReasons: [], duplicateDocNumbers: 0, duplicateDocs: [], skipped: { main: 0, levels: 0 } },
      summary: [], validationMessage: '',
    },
    period,
  }
}

describe('deriveExportPeriod', () => {
  it('uses data.period when set (saved run)', () => {
    expect(deriveExportPeriod(mkPreview([], '2024-05'))).toBe('2024-05')
  })

  it('latest document month among rows — 2024-01 and 2024-03 rows → 2024-03', () => {
    const rows = [
      mkRow(toEpochDay(2024, 1, 15)),
      mkRow(toEpochDay(2024, 3, 10)),
      mkRow(null),
    ]
    expect(deriveExportPeriod(mkPreview(rows))).toBe('2024-03')
  })

  it('month-boundary: last day of 2024-03 → 2024-03; first day of 2024-04 → 2024-04', () => {
    expect(deriveExportPeriod(mkPreview([mkRow(toEpochDay(2024, 3, 31))]))).toBe('2024-03')
    expect(deriveExportPeriod(mkPreview([mkRow(toEpochDay(2024, 4, 1))]))).toBe('2024-04')
  })

  it('fallback when no row has a positive documentDate → current UTC month', () => {
    const result = deriveExportPeriod(mkPreview([mkRow(null), mkRow(0)]))
    const now = new Date()
    const expected = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`
    expect(result).toBe(expected)
  })
})

describe('workerRef reset on onerror', () => {
  it('onerror resets workerRef so the next export creates a new Worker', () => {
    const cb = makeCb()
    const { result } = renderHook(() => useWorker(cb))
    // First export — creates Worker A
    act(() => { result.current.startExport(emptyPreview()) })
    const workerA = FakeWorker.instance
    expect(workerA).not.toBeNull()
    // onerror fires — workerRef should be cleared
    act(() => { workerA!.onerror!(new ErrorEvent('error')) })
    // Second export — must create a new Worker
    act(() => { result.current.startExport(emptyPreview()) })
    const workerB = FakeWorker.instance
    expect(workerB).not.toBeNull()
    expect(workerB).not.toBe(workerA)
  })
})
