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
const mockStartParse = vi.fn()
const mockStartCalculate = vi.fn()
const mockStartExport = vi.fn()

vi.mock('./hooks/useWorker', () => ({
  useWorker: (cb: WorkerCallbacks) => { capturedCb = cb; return { startParse: mockStartParse, startCalculate: mockStartCalculate, startExport: mockStartExport } },
  deriveExportPeriod: vi.fn().mockReturnValue('2024-01'),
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

/** Waits until the keydown listener is attached (Ctrl+O clicks the hidden file input), so a negative E check is meaningful. */
async function listenerReady() {
  const spy = vi.spyOn(screen.getByTestId('file-input'), 'click')
  await waitFor(() => { fireEvent.keyDown(document, { key: 'o', ctrlKey: true }); expect(spy).toHaveBeenCalled() })
  spy.mockRestore()
}

describe('Keyboard shortcut guards', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    capturedCb = null
    vi.mocked(client.me).mockResolvedValue(undefined)
    vi.mocked(client.listRuns).mockResolvedValue([])
  })

  it('Ctrl+E ignored when no preview shown (initial state)', async () => {
    wrap(<AppShell />)
    await waitFor(() => expect(capturedCb).not.toBeNull())
    await listenerReady()
    // Remain in initial state — no onDone called
    fireEvent.keyDown(document, { key: 'e', ctrlKey: true })
    expect(mockStartExport).not.toHaveBeenCalled()
  })

  it('Cmd+E ignored when no preview shown (initial state)', async () => {
    wrap(<AppShell />)
    await waitFor(() => expect(capturedCb).not.toBeNull())
    await listenerReady()
    fireEvent.keyDown(document, { key: 'e', metaKey: true })
    expect(mockStartExport).not.toHaveBeenCalled()
  })

  it('Ctrl+E ignored while a second file is processing (stale previous result)', async () => {
    wrap(<AppShell />)
    await waitFor(() => expect(screen.getByTestId('file-input')).toBeInTheDocument())
    const input = screen.getByTestId('file-input')
    const pick = () => {
      Object.defineProperty(input, 'files', { value: [new File([new Uint8Array([0x50, 0x4b, 3, 4])], 't.xlsx')], configurable: true })
      fireEvent.change(input)
    }
    pick()
    act(() => { capturedCb!.onDone(mockResult) })
    await waitFor(() => expect(screen.getByText('Kết quả tính toán')).toBeInTheDocument())
    pick()
    await waitFor(() => expect(screen.getAllByRole('progressbar').length).toBeGreaterThan(0))
    await listenerReady()
    fireEvent.keyDown(document, { key: 'e', ctrlKey: true })
    expect(mockStartExport).not.toHaveBeenCalled()
  })
})
