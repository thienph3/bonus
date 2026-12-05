/**
 * Dashboard component tests: T-202, T-203, T-204, T-206, T-207.
 * Also: TK 131 notice, no reconciliation tick, new totals labels, customer name.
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
  rows: [{ id: 'row1', mainDataId: 'm1', originalIdx: 0, sourceRow: 2, sortedIdx: 0, type: 0,
    bonusDecrease: 1000, nonBonusDecrease: 0, bonusIncrease: 0, nonBonusIncrease: 0,
    paymentDueDate: 0, paymentDueDate1: null, paymentDueDate2: null, paymentDueDate3: null,
    bonus1: 1000000, bonus2: 0, bonus3: 0, calculateStatus: 'valid', calculateMessage: '',
    idx: null, customerCode: 'CUST01', customerName: 'Test', branch: 'HN', seasonalCode: 'VV001',
    documentNumber: 'CT001', documentDate: null, description: null, correspondingAccount: null,
    increase: null, decrease: 1000, adjustIncrease: null, adjustDecrease: null, endAmount: null,
    paymentPeriod: 30, code: null, salesMethod: 'TT',
  } as PipelineResult['rows'][0]],
  matchingDetails: [],
  totals: { totalBonus: 1000000, pushed: 1000000, consumed: 1000000, remaining: 0, recon: true },
  warnings: { invalid: 0, openingBalance: 0, invalidReasons: [], duplicateDocNumbers: 0, duplicateDocs: [], skipped: { main: 0, levels: 0 } },
  summary: [{ customerCode: 'CUST01', customerName: 'Test', records: 1, bonus1: 1000000, bonus2: 0, bonus3: 0, totalBonus: 1000000 } as PipelineResult['summary'][0]],
  validationMessage: '✅ Dữ liệu hợp lệ',
}

function wrap(ui: React.ReactElement) {
  return render(<ThemeProvider theme={theme}>{ui}</ThemeProvider>)
}

function previewProps(extra?: Partial<DashboardContentProps>): DashboardContentProps {
  return { appState: 'preview', previewData: { result: mockResult, period: '2024-01' }, overviewData: null,
    errorMsg: '', logs: [], progressStep: 0, progressMsg: '', onFileOpen: vi.fn(), onCalculate: vi.fn(),
    onExport: vi.fn(), onSaveRun: vi.fn(), onBack: vi.fn(), ...extra }
}

describe('Dashboard tests', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(client.me).mockResolvedValue(undefined)
    vi.mocked(client.listRuns).mockResolvedValue([])
    vi.mocked(client.logout).mockResolvedValue(undefined)
  })

  it('T-202: 401 from API call → login screen shown', async () => {
    const UE = client.UnauthorizedError as new () => Error
    vi.mocked(client.listRuns).mockRejectedValue(new UE())
    wrap(<AppShell />)
    await waitFor(() => expect(screen.getByRole('button', { name: /đăng nhập/i })).toBeInTheDocument(), { timeout: 3000 })
  })

  it('T-203: logout calls API and returns to login', async () => {
    wrap(<AppShell />)
    await waitFor(() => expect(screen.getByTitle('Đăng xuất')).toBeInTheDocument())
    fireEvent.click(screen.getByTitle('Đăng xuất'))
    await waitFor(() => expect(vi.mocked(client.logout)).toHaveBeenCalled())
    await waitFor(() => expect(screen.getByRole('button', { name: /đăng nhập/i })).toBeInTheDocument())
  })

  it('T-204: initial state → file-open button', () => {
    const p: DashboardContentProps = { appState: 'initial', previewData: null, overviewData: null, errorMsg: '', logs: [], progressStep: 0, progressMsg: '', onFileOpen: vi.fn(), onCalculate: vi.fn(), onExport: vi.fn(), onSaveRun: vi.fn(), onBack: vi.fn() }
    wrap(<DashboardContent {...p} />)
    expect(screen.getByRole('button', { name: /chọn file excel/i })).toBeInTheDocument()
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
  })

  it('T-204: initial state → TK 131 notice shown', () => {
    const p: DashboardContentProps = { appState: 'initial', previewData: null, overviewData: null, errorMsg: '', logs: [], progressStep: 0, progressMsg: '', onFileOpen: vi.fn(), onCalculate: vi.fn(), onExport: vi.fn(), onSaveRun: vi.fn(), onBack: vi.fn() }
    wrap(<DashboardContent {...p} />)
    expect(screen.getByText(/TK 131/)).toBeInTheDocument()
  })

  it('T-204: processing state → spinner visible', () => {
    const p: DashboardContentProps = { appState: 'processing', previewData: null, overviewData: null, errorMsg: '', logs: [], progressStep: 0, progressMsg: 'Đang xử lý…', onFileOpen: vi.fn(), onCalculate: vi.fn(), onExport: vi.fn(), onSaveRun: vi.fn(), onBack: vi.fn() }
    wrap(<DashboardContent {...p} />)
    expect(screen.getAllByRole('progressbar').length).toBeGreaterThan(0)
  })

  it('T-204: preview state → summary cards', () => {
    wrap(<DashboardContent {...previewProps()} />)
    expect(screen.getByText('Kết quả tính toán')).toBeInTheDocument()
  })

  it('T-204: preview state → new totals labels, no reconciliation tick', () => {
    wrap(<DashboardContent {...previewProps()} />)
    expect(screen.getByText(/tổng thanh toán/i)).toBeInTheDocument()
    expect(screen.queryByText(/đối soát/i)).not.toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/[✓✗]/)
  })

  it('T-204: preview state → customer name shown next to code', () => {
    wrap(<DashboardContent {...previewProps()} />)
    // CustomerTable shows code and name in separate columns
    expect(screen.getByText('CUST01')).toBeInTheDocument()
    expect(screen.getByText('Test')).toBeInTheDocument()
  })

  it('T-204: exported state → export-success illustration', () => {
    const p: DashboardContentProps = { appState: 'exported', previewData: null, overviewData: null, errorMsg: '', logs: [], progressStep: 0, progressMsg: '', onFileOpen: vi.fn(), onCalculate: vi.fn(), onExport: vi.fn(), onSaveRun: vi.fn(), onBack: vi.fn() }
    wrap(<DashboardContent {...p} />)
    expect(screen.getByAltText(/xuất file thành công/i)).toBeInTheDocument()
  })

  it('T-204: error state → error panel', () => {
    const p: DashboardContentProps = { appState: 'error', previewData: null, overviewData: null, errorMsg: 'Lỗi đọc file', logs: [], progressStep: 0, progressMsg: '', onFileOpen: vi.fn(), onCalculate: vi.fn(), onExport: vi.fn(), onSaveRun: vi.fn(), onBack: vi.fn() }
    wrap(<DashboardContent {...p} />)
    expect(screen.getByTestId('error-text')).toBeInTheDocument()
  })

  it('T-206: storage banner present with D1 and 7-day notices', async () => {
    wrap(<AppShell />)
    const banner = await screen.findByTestId('storage-banner', {}, { timeout: 3000 })
    expect(banner).toBeInTheDocument()
    expect(banner).toHaveTextContent(/D1/)
    expect(banner).toHaveTextContent(/không mã hóa/)
    expect(banner).toHaveTextContent(/7 ngày/)
  })

  it('T-207: error text from worker is truncated, no HTML tags', () => {
    const p: DashboardContentProps = { appState: 'error', previewData: null, overviewData: null, errorMsg: 'x'.repeat(2000), logs: [], progressStep: 0, progressMsg: '', onFileOpen: vi.fn(), onCalculate: vi.fn(), onExport: vi.fn(), onSaveRun: vi.fn(), onBack: vi.fn() }
    wrap(<DashboardContent {...p} />)
    const el = screen.getByTestId('error-text')
    expect(el.textContent!.length).toBeLessThanOrEqual(500)
    expect(el.innerHTML).not.toMatch(/<script/i)
  })
})
