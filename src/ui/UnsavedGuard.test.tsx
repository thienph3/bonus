/**
 * UnsavedGuard UI tests:
 * - confirm dialog on "Chọn file khác" / Ctrl+O / Cmd+O / logout when unsaved
 * - no confirm when saved result (runId set)
 * - beforeunload prevented while unsaved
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

let capturedCb: WorkerCallbacks | null = null
const mockStartParse = vi.fn()
const mockStartExport = vi.fn()
vi.mock('./hooks/useWorker', () => ({
  useWorker: (cb: WorkerCallbacks) => { capturedCb = cb; return { startParse: mockStartParse, startCalculate: vi.fn(), startExport: mockStartExport } },
  deriveExportPeriod: vi.fn().mockReturnValue('2024-01'),
}))

const mockResult: PipelineResult = {
  rows: [], matchingDetails: [],
  totals: { totalBonus: 0, pushed: 0, consumed: 0, remaining: 0, recon: true },
  warnings: { invalid: 0, openingBalance: 0, invalidReasons: [], duplicateDocNumbers: 0, duplicateDocs: [], skipped: { main: 0, levels: 0 } },
  summary: [], validationMessage: '',
}

function wrap() { return render(<ThemeProvider theme={theme}><AppShell /></ThemeProvider>) }

async function goToPreviewUnsaved() {
  wrap()
  await waitFor(() => expect(capturedCb).not.toBeNull())
  act(() => { capturedCb!.onDone(mockResult) })
  await waitFor(() => expect(screen.getByText('Kết quả tính toán')).toBeInTheDocument())
}

describe('UnsavedGuard — confirm on destructive actions', () => {
  beforeEach(() => {
    vi.clearAllMocks(); capturedCb = null
    vi.mocked(client.me).mockResolvedValue(undefined)
    vi.mocked(client.listRuns).mockResolvedValue([])
    vi.mocked(client.logout).mockResolvedValue(undefined)
  })

  it('"Chọn file khác" shows confirm dialog when result is unsaved', async () => {
    await goToPreviewUnsaved()
    fireEvent.click(screen.getByRole('button', { name: /chọn file khác/i }))
    await waitFor(() => expect(screen.getByText(/kết quả chưa được lưu/i)).toBeInTheDocument())
  })

  it('Ctrl+O shows confirm dialog when result is unsaved', async () => {
    await goToPreviewUnsaved()
    fireEvent.keyDown(document, { key: 'o', ctrlKey: true })
    await waitFor(() => expect(screen.getByText(/kết quả chưa được lưu/i)).toBeInTheDocument())
  })

  it('Cmd+O shows confirm dialog when result is unsaved', async () => {
    await goToPreviewUnsaved()
    fireEvent.keyDown(document, { key: 'o', metaKey: true })
    await waitFor(() => expect(screen.getByText(/kết quả chưa được lưu/i)).toBeInTheDocument())
  })

  it('Logout shows confirm dialog when result is unsaved', async () => {
    await goToPreviewUnsaved()
    fireEvent.click(screen.getByTitle('Đăng xuất'))
    await waitFor(() => expect(screen.getByText(/kết quả chưa được lưu/i)).toBeInTheDocument())
  })

  it('"Bỏ kết quả" confirm: proceeds to file open', async () => {
    await goToPreviewUnsaved()
    const fileInput = screen.getByTestId('file-input')
    const clickSpy = vi.spyOn(fileInput, 'click')
    fireEvent.click(screen.getByRole('button', { name: /chọn file khác/i }))
    await waitFor(() => screen.getByText(/kết quả chưa được lưu/i))
    fireEvent.click(screen.getByRole('button', { name: /bỏ kết quả/i }))
    expect(clickSpy).toHaveBeenCalled()
  })

  it('"Hủy" cancel: dialog closes, no file open', async () => {
    await goToPreviewUnsaved()
    const fileInput = screen.getByTestId('file-input')
    const clickSpy = vi.spyOn(fileInput, 'click')
    fireEvent.click(screen.getByRole('button', { name: /chọn file khác/i }))
    await waitFor(() => screen.getByText(/kết quả chưa được lưu/i))
    fireEvent.click(screen.getByRole('button', { name: /^hủy$/i }))
    await waitFor(() => expect(screen.queryByText(/kết quả chưa được lưu/i)).not.toBeInTheDocument())
    expect(clickSpy).not.toHaveBeenCalled()
  })

  it('no confirm dialog when saved result (runId set)', async () => {
    const run = { id: 'rt', name: 'x', period: '2024-01', createdAt: 1,
      summary: { rows: 0, customers: 0, totalBonus: 0, bonus1: 0, bonus2: 0, bonus3: 0, pushed: 0, consumed: 0, remaining: 0 },
      chunks: { results: 1, matching: 0, meta: 1 } }
    vi.mocked(client.listRuns).mockResolvedValue([run])
    vi.mocked(client.openRun).mockResolvedValue({
      info: run, results: [], matching: [],
      meta: { warnings: null, summaryRows: [], validationMessage: '', totals: null },
    } as OpenRunResult)
    wrap()
    // Navigate to RunListPage and open the run
    await waitFor(() => fireEvent.click(screen.getByRole('button', { name: /các kỳ đã lưu/i })))
    await waitFor(() => fireEvent.click(screen.getByRole('button', { name: /^mở$/i })))
    await waitFor(() => expect(screen.getByText('Kết quả tính toán')).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: /chọn file khác/i }))
    await new Promise(r => setTimeout(r, 60))
    expect(screen.queryByText(/kết quả chưa được lưu/i)).not.toBeInTheDocument()
  })

  it('beforeunload is prevented while preview is unsaved', async () => {
    await goToPreviewUnsaved()
    const e = new Event('beforeunload')
    const spy = vi.spyOn(e, 'preventDefault')
    window.dispatchEvent(e)
    expect(spy).toHaveBeenCalled()
  })

  it('opening a saved run while unsaved shows confirm dialog', async () => {
    const run = { id: 'rt2', name: 'y', period: '2024-02', createdAt: 2,
      summary: { rows: 0, customers: 0, totalBonus: 0, bonus1: 0, bonus2: 0, bonus3: 0, pushed: 0, consumed: 0, remaining: 0 },
      chunks: { results: 1, matching: 0, meta: 1 } }
    vi.mocked(client.listRuns).mockResolvedValue([run])
    vi.mocked(client.openRun).mockResolvedValue({ info: run, results: [], matching: [], meta: { warnings: null, summaryRows: [], validationMessage: '', totals: null } } as OpenRunResult)
    await goToPreviewUnsaved()
    // Navigate to RunListPage, then click Mở → guard should block
    fireEvent.click(screen.getByRole('button', { name: /các kỳ đã lưu/i }))
    await waitFor(() => screen.getByRole('button', { name: /^mở$/i }))
    fireEvent.click(screen.getByRole('button', { name: /^mở$/i }))
    await waitFor(() => expect(screen.getByText(/kết quả chưa được lưu/i)).toBeInTheDocument())
  })
})
