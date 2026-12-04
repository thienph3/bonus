/**
 * WorkerFlow tests: file→worker→preview, worker-error, shortcuts, export download, save error.
 * Mocks the useWorker hook to capture callbacks and simulate worker messages.
 */
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import { vi, describe, it, expect, beforeEach } from 'vitest'
import { ThemeProvider } from '@mui/material/styles'
import { theme } from '../theme'
import AppShell from './AppShell'
import type { WorkerCallbacks } from './hooks/useWorker'
import type { PipelineResult } from '../core/pipeline'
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

// Capture worker callbacks to simulate worker messages
let capturedCb: WorkerCallbacks | null = null
const mockStartRun = vi.fn()
const mockStartExport = vi.fn()

vi.mock('./hooks/useWorker', () => ({
  useWorker: (cb: WorkerCallbacks) => { capturedCb = cb; return { startRun: mockStartRun, startExport: mockStartExport } },
}))

const mockResult: PipelineResult = {
  rows: [], matchingDetails: [],
  totals: { totalBonus: 1000000, pushed: 1000000, consumed: 1000000, remaining: 0, recon: true },
  warnings: { invalid: 0, openingBalance: 0, invalidReasons: [], duplicateDocNumbers: 0, duplicateDocs: [], skipped: { main: 0, levels: 0 } },
  summary: [{ customerCode: 'CUST01', customerName: 'Test', records: 1, bonus1: 1000000, bonus2: 0, bonus3: 0, totalBonus: 1000000 }],
  validationMessage: '✅ Dữ liệu hợp lệ',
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

  // file → worker → preview: simulates worker sending done message
  it('file → worker → preview shows summary cards', async () => {
    wrap(<AppShell />)
    await waitFor(() => expect(screen.getByTestId('file-input')).toBeInTheDocument())
    expect(capturedCb).not.toBeNull()

    const fileInput = screen.getByTestId('file-input')
    const file = new File([new Uint8Array([0x50, 0x4b, 0x03, 0x04])], 'test.xlsx')
    Object.defineProperty(fileInput, 'files', { value: [file], configurable: true })
    fireEvent.change(fileInput)

    // Dashboard sets appState='processing' before calling startRun
    await waitFor(() => expect(screen.getAllByRole('progressbar').length).toBeGreaterThan(0))

    // Simulate worker done
    act(() => { capturedCb!.onDone(mockResult) })
    await waitFor(() => expect(screen.getByText('Kết quả tính toán')).toBeInTheDocument())
  })

  // worker onerror → error state via onError callback
  it('worker-error: worker onerror → error state shown', async () => {
    wrap(<AppShell />)
    await waitFor(() => expect(capturedCb).not.toBeNull())
    act(() => { capturedCb!.onError('Lỗi không xác định. Kiểm tra lại tệp và thử lại.') })
    await waitFor(() => expect(screen.getByTestId('error-text')).toBeInTheDocument())
  })

  // worker ErrorMessage → error state
  it('worker ErrorMessage → error state shown', async () => {
    wrap(<AppShell />)
    await waitFor(() => expect(capturedCb).not.toBeNull())
    act(() => { capturedCb!.onError('Không đọc được tệp Excel. Kiểm tra định dạng và thử lại.') })
    await waitFor(() => expect(screen.getByTestId('error-text')).toBeInTheDocument())
  })

  // Ctrl+O shortcut opens file dialog
  it('shortcut-open: Ctrl+O opens file input', async () => {
    wrap(<AppShell />)
    await waitFor(() => expect(screen.getByTestId('file-input')).toBeInTheDocument())
    const fileInput = screen.getByTestId('file-input')
    const clickSpy = vi.spyOn(fileInput, 'click')
    // The keydown listener is attached in an effect after the input renders; retry until it is in place.
    await waitFor(() => { fireEvent.keyDown(document, { key: 'o', ctrlKey: true }); expect(clickSpy).toHaveBeenCalled() })
  })

  // Cmd+O shortcut (macOS)
  it('shortcut-open: Cmd+O (metaKey) also opens file input', async () => {
    wrap(<AppShell />)
    await waitFor(() => expect(screen.getByTestId('file-input')).toBeInTheDocument())
    const fileInput = screen.getByTestId('file-input')
    const clickSpy = vi.spyOn(fileInput, 'click')
    // The keydown listener is attached in an effect after the input renders; retry until it is in place.
    await waitFor(() => { fireEvent.keyDown(document, { key: 'o', metaKey: true }); expect(clickSpy).toHaveBeenCalled() })
  })

  // export-download: Ctrl+E triggers startExport; export_done → exported state
  it('export-download: export_done → exported state and Ctrl+E triggers export', async () => {
    wrap(<AppShell />)
    await waitFor(() => expect(capturedCb).not.toBeNull())

    // Go to preview state
    act(() => { capturedCb!.onDone({ ...mockResult }) })
    await waitFor(() => expect(screen.getByText('Kết quả tính toán')).toBeInTheDocument())

    // Ctrl+E triggers handleExport → startExport
    await waitFor(() => { fireEvent.keyDown(document, { key: 'e', ctrlKey: true }); expect(mockStartExport).toHaveBeenCalled() })

    // Simulate export_done → exported state
    act(() => { capturedCb!.onExportDone() })
    await waitFor(() => expect(screen.getByAltText(/xuất file thành công/i)).toBeInTheDocument())
  })

  // open-run: clicking Mở shows preview rendered from stored data; Lưu kỳ hidden
  it('open-run: Mở shows preview; Lưu kỳ hidden for opened run', async () => {
    const run = { id: 'rt', name: 'x', period: '2024-01', createdAt: 1,
      summary: { rows: 0, customers: 0, totalBonus: 0, bonus1: 0, bonus2: 0, bonus3: 0, pushed: 0, consumed: 0, remaining: 0 },
      chunks: { results: 1, matching: 0, meta: 1 } }
    vi.mocked(client.listRuns).mockResolvedValue([run])
    vi.mocked(client.openRun).mockResolvedValue({
      info: run, results: [], matching: [],
      meta: { warnings: null, summaryRows: [], validationMessage: '', totals: null },
    } as OpenRunResult)
    wrap(<AppShell />)
    await waitFor(() => fireEvent.click(screen.getByRole('button', { name: /^mở$/i })))
    await waitFor(() => expect(screen.getByText('Kết quả tính toán')).toBeInTheDocument())
    expect(screen.queryByRole('button', { name: /lưu kỳ/i })).not.toBeInTheDocument()
  })

  // save-error: SaveRunDialog shows error message on uploadRun failure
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

  // listRuns called once after mount
  it('listRuns called exactly once after mount', async () => {
    wrap(<AppShell />)
    await waitFor(() => expect(vi.mocked(client.listRuns)).toHaveBeenCalledTimes(1))
    // Extra time to catch any re-render-triggered calls
    await new Promise(r => setTimeout(r, 60))
    expect(vi.mocked(client.listRuns)).toHaveBeenCalledTimes(1)
  })

  // Ctrl+E ignored unless a preview is shown
})

