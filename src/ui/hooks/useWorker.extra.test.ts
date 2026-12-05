/**
 * useWorker extra tests: startRemerge, startExportIssues, deriveExportPeriod.
 * Split from useWorker.test.ts to keep each file ≤200 LOC.
 */
import { renderHook, act } from '@testing-library/react'
import { vi, describe, it, expect, beforeEach } from 'vitest'
import { useWorker, deriveExportPeriod, type WorkerCallbacks } from './useWorker'
import type { PreviewData } from '../types'
import type { PipelineRow } from '../../core/pipeline'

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
  return { onProgress: vi.fn(), onParsed: vi.fn(), onDone: vi.fn(), onError: vi.fn(), onExportDone: vi.fn(), onExportError: vi.fn(), onIssuesDone: vi.fn(), onIssuesError: vi.fn() }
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

describe('startRemerge and startExportIssues', () => {
  beforeEach(() => { FakeWorker.instance = null; vi.clearAllMocks() })

  it('startRemerge sends remerge message with merges', () => {
    const cb = makeCb()
    const { result } = renderHook(() => useWorker(cb))
    act(() => { result.current.startExport(emptyPreview()) }) // creates worker
    const merge = { field: 'seasonalCode' as const, from: ['vv001'], to: 'VV001' }
    act(() => { result.current.startRemerge([merge]) })
    expect(FakeWorker.instance!.postMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'remerge', merges: [merge] }))
  })

  it('startExportIssues sends export_issues message', () => {
    const cb = makeCb()
    const { result } = renderHook(() => useWorker(cb))
    act(() => { result.current.startExport(emptyPreview()) })
    act(() => { result.current.startExportIssues() })
    expect(FakeWorker.instance!.postMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'export_issues' }))
  })

  it('issues_done triggers download with CKTT_can_sua.xlsx', () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:issues')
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
    act(() => { result.current.startExportIssues() })
    act(() => { FakeWorker.instance!.onmessage!({ data: { type: 'issues_done', bytes: new ArrayBuffer(4) } } as MessageEvent) })
    expect(downloads).toContain('CKTT_can_sua.xlsx')
    vi.mocked(document.createElement).mockRestore()
  })

  it('issues_error fires onIssuesError', () => {
    const cb = makeCb()
    const { result } = renderHook(() => useWorker(cb))
    act(() => { result.current.startExportIssues() })
    act(() => { FakeWorker.instance!.onmessage!({ data: { type: 'issues_error', message: 'Lỗi xuất danh sách' } } as MessageEvent) })
    expect(cb.onIssuesError).toHaveBeenCalledWith('Lỗi xuất danh sách')
  })

  it('startCalculate with merges includes them in the message', () => {
    const cb = makeCb()
    const { result } = renderHook(() => useWorker(cb))
    act(() => { result.current.startExport(emptyPreview()) })
    const merge = { field: 'branch' as const, from: ['hn'], to: 'HN' }
    act(() => { result.current.startCalculate([merge]) })
    expect(FakeWorker.instance!.postMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'calculate', merges: [merge] }))
  })
})
