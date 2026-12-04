/**
 * Dashboard component tests: T-202, T-203, T-204, T-206, T-207.
 * T-205 (delete run/all) moved to RunSelector.test.tsx.
 */
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { vi, describe, it, expect, beforeEach } from 'vitest'
import { ThemeProvider } from '@mui/material/styles'
import { theme } from '../theme'
import AppShell from './AppShell'
import { DashboardContent } from './DashboardContent'
import type { DashboardContentProps } from './DashboardContent'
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

vi.stubGlobal('Worker', vi.fn(() => ({ onmessage: null, onerror: null, onmessageerror: null, postMessage: vi.fn(), terminate: vi.fn() })))

export const mockResult: PipelineResult = {
  rows: [],
  matchingDetails: [],
  totals: { totalBonus: 1000000, pushed: 1000000, consumed: 1000000, remaining: 0, recon: true },
  warnings: { invalid: 0, openingBalance: 0, invalidReasons: [], duplicateDocNumbers: 0, duplicateDocs: [], skipped: { main: 0, levels: 0 } },
  summary: [{ customerCode: 'CUST01', customerName: 'Test', records: 1, bonus1: 1000000, bonus2: 0, bonus3: 0, totalBonus: 1000000 }],
  validationMessage: '✅ Dữ liệu hợp lệ',
}

function wrap(ui: React.ReactElement) {
  return render(<ThemeProvider theme={theme}>{ui}</ThemeProvider>)
}

describe('Dashboard tests', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(client.me).mockResolvedValue(undefined)
    vi.mocked(client.listRuns).mockResolvedValue([])
    vi.mocked(client.logout).mockResolvedValue(undefined)
  })

  // T-202: 401 from data API → back to login screen
  it('T-202: 401 from API call → login screen shown', async () => {
    const UE = client.UnauthorizedError as new () => Error
    vi.mocked(client.listRuns).mockRejectedValue(new UE())
    wrap(<AppShell />)
    await waitFor(() => expect(screen.getByRole('button', { name: /đăng nhập/i })).toBeInTheDocument(), { timeout: 3000 })
  })

  // T-203: logout button → POST /api/logout called → login screen
  it('T-203: logout calls API and returns to login', async () => {
    wrap(<AppShell />)
    await waitFor(() => expect(screen.getByTitle('Đăng xuất')).toBeInTheDocument())
    fireEvent.click(screen.getByTitle('Đăng xuất'))
    await waitFor(() => expect(vi.mocked(client.logout)).toHaveBeenCalled())
    await waitFor(() => expect(screen.getByRole('button', { name: /đăng nhập/i })).toBeInTheDocument())
  })

  // T-204: each AppState renders correct primary element
  it('T-204: initial state → file-open button', () => {
    const p: DashboardContentProps = { appState: 'initial', previewData: null, errorMsg: '', logs: [], progressStep: 0, progressMsg: '', onFileOpen: vi.fn(), onExport: vi.fn(), onSaveRun: vi.fn(), onBack: vi.fn() }
    wrap(<DashboardContent {...p} />)
    expect(screen.getByRole('button', { name: /chọn file excel/i })).toBeInTheDocument()
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
  })

  it('T-204: processing state → spinner visible', () => {
    const p: DashboardContentProps = { appState: 'processing', previewData: null, errorMsg: '', logs: [], progressStep: 0, progressMsg: 'Đang xử lý…', onFileOpen: vi.fn(), onExport: vi.fn(), onSaveRun: vi.fn(), onBack: vi.fn() }
    wrap(<DashboardContent {...p} />)
    expect(screen.getAllByRole('progressbar').length).toBeGreaterThan(0)
  })

  it('T-204: preview state → summary cards', () => {
    const p: DashboardContentProps = { appState: 'preview', previewData: { result: mockResult, period: '2024-01' }, errorMsg: '', logs: [], progressStep: 0, progressMsg: '', onFileOpen: vi.fn(), onExport: vi.fn(), onSaveRun: vi.fn(), onBack: vi.fn() }
    wrap(<DashboardContent {...p} />)
    expect(screen.getByText('Kết quả tính toán')).toBeInTheDocument()
  })

  it('T-204: exported state → export-success illustration', () => {
    const p: DashboardContentProps = { appState: 'exported', previewData: null, errorMsg: '', logs: [], progressStep: 0, progressMsg: '', onFileOpen: vi.fn(), onExport: vi.fn(), onSaveRun: vi.fn(), onBack: vi.fn() }
    wrap(<DashboardContent {...p} />)
    expect(screen.getByAltText(/xuất file thành công/i)).toBeInTheDocument()
  })

  it('T-204: error state → error panel', () => {
    const p: DashboardContentProps = { appState: 'error', previewData: null, errorMsg: 'Lỗi đọc file', logs: [], progressStep: 0, progressMsg: '', onFileOpen: vi.fn(), onExport: vi.fn(), onSaveRun: vi.fn(), onBack: vi.fn() }
    wrap(<DashboardContent {...p} />)
    expect(screen.getByTestId('error-text')).toBeInTheDocument()
  })

  // T-206: storage banner present with required text
  it('T-206: storage banner present with D1 and 7-day notices', async () => {
    wrap(<AppShell />)
    // Wait for auth check to complete (me() resolves)
    const banner = await screen.findByTestId('storage-banner', {}, { timeout: 3000 })
    expect(banner).toBeInTheDocument()
    expect(banner).toHaveTextContent(/D1/)
    expect(banner).toHaveTextContent(/không mã hóa/)
    expect(banner).toHaveTextContent(/7 ngày/)
  })

  // T-207: error text truncated to ≤ 500 chars, no HTML tags
  it('T-207: error text from worker is truncated, no HTML tags', () => {
    const p: DashboardContentProps = { appState: 'error', previewData: null, errorMsg: 'x'.repeat(2000), logs: [], progressStep: 0, progressMsg: '', onFileOpen: vi.fn(), onExport: vi.fn(), onSaveRun: vi.fn(), onBack: vi.fn() }
    wrap(<DashboardContent {...p} />)
    const el = screen.getByTestId('error-text')
    expect(el.textContent!.length).toBeLessThanOrEqual(500)
    expect(el.innerHTML).not.toMatch(/<script/i)
  })
})
