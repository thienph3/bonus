/**
 * WorkerFlow tests: file→parse→overview→calculate→preview, worker-error, shortcuts, export, save error.
 * Mocks useWorker to capture callbacks and simulate worker messages.
 */
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import { vi, describe, it, expect, beforeEach } from 'vitest'
import { ThemeProvider } from '@mui/material/styles'
import { theme } from '../theme'
import AppShell from './AppShell'
import type { WorkerCallbacks } from './hooks/useWorker'
import type { PipelineResult } from '../core/pipeline'
import type { DataProfile } from '../core/profile'
import type { OpenRunResult } from '../api/client'

vi.mock('write-excel-file/browser', async () => import('write-excel-file/node'))

vi.mock('../api/client', () => ({
  me: vi.fn(), login: vi.fn(), logout: vi.fn(), listRuns: vi.fn(),
  uploadRun: vi.fn(), openRun: vi.fn(), deleteRun: vi.fn(), deleteAll: vi.fn(),
  UnauthorizedError: class UnauthorizedError extends Error {
    constructor() { super('Unauthorized'); this.name = 'UnauthorizedError' }
  },
  ApiError: class ApiError extends Error {
    constructor(public status: number, public code: string) { super(`HTTP ${status}: ${code}`) }
  },
}))

import * as client from '../api/client'

let capturedCb: WorkerCallbacks | null = null
const mockStartParse = vi.fn()
const mockStartCalculate = vi.fn()
const mockStartExport = vi.fn()
const mockStartRemerge = vi.fn()
const mockStartExportIssues = vi.fn()

vi.mock('./hooks/useWorker', () => ({
  useWorker: (cb: WorkerCallbacks) => { capturedCb = cb; return { startParse: mockStartParse, startCalculate: mockStartCalculate, startExport: mockStartExport, startRemerge: mockStartRemerge, startExportIssues: mockStartExportIssues } },
  deriveExportPeriod: vi.fn().mockReturnValue('2024-01'),
}))

const mockResult: PipelineResult = {
  rows: [], matchingDetails: [],
  totals: { totalBonus: 1000000, pushed: 1000000, consumed: 1000000, remaining: 0, recon: true },
  warnings: { invalid: 0, openingBalance: 0, invalidReasons: [], duplicateDocNumbers: 0, duplicateDocs: [], skipped: { main: 0, levels: 0 } },
  summary: [{ customerCode: 'CUST01', customerName: 'Test', records: 1, bonus1: 1000000, bonus2: 0, bonus3: 0, totalBonus: 1000000 }],
  validationMessage: '✅ Dữ liệu hợp lệ',
}

const mockProfile: DataProfile = {
  rowCount: 10, distinctCustomers: 2, distinctBranches: 1,
  dateRange: { min: null, max: null }, totalIncrease: 0, totalDecrease: 0,
  fields: { seasonalCode: { values: [], more: 0, moreRows: 0 }, salesMethod: { values: [], more: 0, moreRows: 0 }, branch: { values: [], more: 0, moreRows: 0 }, correspondingAccount: { values: [], more: 0, moreRows: 0 }, paymentPeriod: { values: [], more: 0, moreRows: 0 } },
  emptyCounts: { documentNumber: 0, documentDate: 0, paymentPeriod: 0, seasonalCode: 0, salesMethod: 0, customerCode: 0, branch: 0 },
  lookAlikes: { seasonalCode: { groups: [], more: 0 }, salesMethod: { groups: [], more: 0 }, branch: { groups: [], more: 0 }, correspondingAccount: { groups: [], more: 0 }, paymentPeriod: { groups: [], more: 0 } },
  levelCoverage: { pairsWithNoLevel: [], pairsWithNoLevelMore: 0, belowPeriodRows: [], belowPeriodRowsMore: 0 },
  levelConfigSummary: { rowCount: 0, seasonalCodes: [], seasonalCodesMore: 0 },
  holidaySummary: { count: 0, dateRange: { min: null, max: null } },
}

function wrap(ui: React.ReactElement) {
  return render(<ThemeProvider theme={theme}>{ui}</ThemeProvider>)
}

describe('Worker flow tests', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    capturedCb = null
    vi.mocked(client.me).mockResolvedValue(undefined)
    vi.mocked(client.listRuns).mockResolvedValue([])
  })

  it('file → parse → overview → calculate → preview flow', async () => {
    wrap(<AppShell />)
    await waitFor(() => expect(screen.getByTestId('file-input')).toBeInTheDocument())
    expect(capturedCb).not.toBeNull()

    // Choose file → processing state
    const fileInput = screen.getByTestId('file-input')
    const file = new File([new Uint8Array([0x50, 0x4b])], 'test.xlsx')
    Object.defineProperty(fileInput, 'files', { value: [file], configurable: true })
    fireEvent.change(fileInput)
    await waitFor(() => expect(screen.getAllByRole('progressbar').length).toBeGreaterThan(0))
    act(() => { capturedCb!.onParsed(mockProfile) })
    await waitFor(() => expect(screen.getByText('Tổng quan dữ liệu')).toBeInTheDocument())
    expect(screen.getByRole('button', { name: /tính toán/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /chọn file khác/i })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /tính toán/i }))
    await waitFor(() => expect(mockStartCalculate).toHaveBeenCalled())
    act(() => { capturedCb!.onDone(mockResult) })
    await waitFor(() => expect(screen.getByText('Kết quả tính toán')).toBeInTheDocument())
  })

  it('worker-error: worker onerror → error state shown', async () => {
    wrap(<AppShell />)
    await waitFor(() => expect(capturedCb).not.toBeNull())
    act(() => { capturedCb!.onError('Lỗi không xác định. Kiểm tra lại tệp và thử lại.') })
    await waitFor(() => expect(screen.getByTestId('error-text')).toBeInTheDocument())
  })

  it('shortcut-open: Ctrl+O opens file input', async () => {
    wrap(<AppShell />)
    await waitFor(() => expect(screen.getByTestId('file-input')).toBeInTheDocument())
    const fileInput = screen.getByTestId('file-input')
    const clickSpy = vi.spyOn(fileInput, 'click')
    await waitFor(() => { fireEvent.keyDown(document, { key: 'o', ctrlKey: true }); expect(clickSpy).toHaveBeenCalled() })
  })

  it('shortcut-open: Cmd+O (metaKey) also opens file input', async () => {
    wrap(<AppShell />)
    await waitFor(() => expect(screen.getByTestId('file-input')).toBeInTheDocument())
    const fileInput = screen.getByTestId('file-input')
    const clickSpy = vi.spyOn(fileInput, 'click')
    await waitFor(() => { fireEvent.keyDown(document, { key: 'o', metaKey: true }); expect(clickSpy).toHaveBeenCalled() })
  })

  it('export-download: Ctrl+E triggers startExport; export_done → exported state', async () => {
    wrap(<AppShell />)
    await waitFor(() => expect(capturedCb).not.toBeNull())
    act(() => { capturedCb!.onDone({ ...mockResult }) })
    await waitFor(() => expect(screen.getByText('Kết quả tính toán')).toBeInTheDocument())
    await waitFor(() => { fireEvent.keyDown(document, { key: 'e', ctrlKey: true }); expect(mockStartExport).toHaveBeenCalled() })
    act(() => { capturedCb!.onExportDone() })
    await waitFor(() => expect(screen.getByAltText(/xuất file thành công/i)).toBeInTheDocument())
  })

  it('open-run: Mở shows preview; Lưu kỳ hidden for opened run', async () => {
    const run = { id: 'rt', name: 'x', period: '2024-01', createdAt: 1,
      summary: { rows: 0, customers: 0, totalBonus: 0, bonus1: 0, bonus2: 0, bonus3: 0, pushed: 0, consumed: 0, remaining: 0 },
      chunks: { results: 1, matching: 0, meta: 1 } }
    vi.mocked(client.listRuns).mockResolvedValue([run])
    vi.mocked(client.openRun).mockResolvedValue({
      info: run, results: [], matching: [], meta: { warnings: null, summaryRows: [], validationMessage: '', totals: null },
    } as OpenRunResult)
    wrap(<AppShell />)
    await waitFor(() => fireEvent.click(screen.getByRole('button', { name: /các kỳ đã lưu/i })))
    await waitFor(() => fireEvent.click(screen.getByRole('button', { name: /^mở$/i })))
    await waitFor(() => expect(screen.getByText('Kết quả tính toán')).toBeInTheDocument())
    expect(screen.queryByRole('button', { name: /lưu kỳ/i })).not.toBeInTheDocument()
  })

  it('save-error: dialog shows error on uploadRun failure', async () => {
    wrap(<AppShell />)
    await waitFor(() => expect(capturedCb).not.toBeNull())
    act(() => { capturedCb!.onDone({ ...mockResult }) })
    await waitFor(() => screen.getByText('Kết quả tính toán'))
    vi.mocked(client.uploadRun).mockRejectedValue(new Error('server error'))
    fireEvent.click(screen.getByRole('button', { name: /lưu kỳ/i }))
    await screen.findByText('Lưu kỳ tính toán')
    fireEvent.change(screen.getByLabelText(/tên kỳ/i), { target: { value: 'x' } })
    fireEvent.click(screen.getByRole('button', { name: /^lưu$/i }))
    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument())
  })

  it('listRuns called exactly once after mount', async () => {
    wrap(<AppShell />)
    await waitFor(() => expect(vi.mocked(client.listRuns)).toHaveBeenCalledTimes(1))
    await new Promise(r => setTimeout(r, 60))
    expect(vi.mocked(client.listRuns)).toHaveBeenCalledTimes(1)
  })

  it('calculate error after parse: shows "Tính toán lại" button (can retry)', async () => {
    wrap(<AppShell />)
    await waitFor(() => expect(capturedCb).not.toBeNull())
    // Parse succeeds → overview state
    act(() => { capturedCb!.onParsed(mockProfile) })
    await waitFor(() => expect(screen.getByRole('button', { name: /tính toán/i })).toBeInTheDocument())
    // Click Tính toán → sets lastAction='calculate'
    fireEvent.click(screen.getByRole('button', { name: /tính toán/i }))
    await waitFor(() => expect(mockStartCalculate).toHaveBeenCalled())
    // Worker sends calculate error → error state
    act(() => { capturedCb!.onError('Lỗi không xác định khi tính toán.') })
    await waitFor(() => expect(screen.getByTestId('error-text')).toBeInTheDocument())
    expect(screen.getByRole('button', { name: /tính toán lại/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /chọn file khác/i })).toBeInTheDocument()
  })

  it('W1: Xuất run → cancel guard → Mở does NOT auto-export', async () => {
    const run = { id: 'rt', name: 'x', period: '2024-01', createdAt: 1,
      summary: { rows: 0, customers: 0, totalBonus: 0, bonus1: 0, bonus2: 0, bonus3: 0, pushed: 0, consumed: 0, remaining: 0 },
      chunks: { results: 1, matching: 0, meta: 1 } }
    vi.mocked(client.listRuns).mockResolvedValue([run])
    vi.mocked(client.openRun).mockResolvedValue({ info: run, results: [], matching: [],
      meta: { warnings: null, summaryRows: [], validationMessage: '', totals: null } } as OpenRunResult)
    wrap(<AppShell />)
    await waitFor(() => expect(capturedCb).not.toBeNull())
    act(() => { capturedCb!.onDone({ ...mockResult }) })   // unsaved preview state
    await waitFor(() => expect(screen.getByText('Kết quả tính toán')).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: /các kỳ đã lưu/i }))
    await waitFor(() => fireEvent.click(screen.getByRole('button', { name: /^xuất$/i })))
    await waitFor(() => fireEvent.click(screen.getByRole('button', { name: /hủy/i })))  // cancel guard
    mockStartExport.mockClear()
    await waitFor(() => fireEvent.click(screen.getByRole('button', { name: /^mở$/i })))
    await waitFor(() => fireEvent.click(screen.getByRole('button', { name: /bỏ kết quả/i }))) // confirm open
    await waitFor(() => expect(vi.mocked(client.openRun)).toHaveBeenCalled())
    expect(mockStartExport).not.toHaveBeenCalled()  // flag not set by cancelled Xuất
  })
})
