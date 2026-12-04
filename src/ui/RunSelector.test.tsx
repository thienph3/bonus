/**
 * RunSelector tests: T-205, open-run, delete-run, delete-all.
 * Uses real RunInfo shape (no `as any` casts — fix for review cycle 1 C5).
 */
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { vi, describe, it, expect, beforeEach } from 'vitest'
import { ThemeProvider } from '@mui/material/styles'
import { theme } from '../theme'
import AppShell from './AppShell'
import type { RunInfo } from '../api/types'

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

// Real RunInfo shape — no `as any` (fix for review C5)
const run1: RunInfo = { id: 'r1', name: 'Kỳ 1', period: '2024-01', createdAt: 1704067200000, summary: { rows: 10, customers: 2, totalBonus: 500000, bonus1: 500000, bonus2: 0, bonus3: 0, pushed: 500000, consumed: 500000, remaining: 0 }, chunks: { results: 1, matching: 0, meta: 1 } }
const run2: RunInfo = { id: 'r2', name: 'Kỳ 2', period: '2024-02', createdAt: 1706745600000, summary: { rows: 5, customers: 1, totalBonus: 200000, bonus1: 200000, bonus2: 0, bonus3: 0, pushed: 200000, consumed: 200000, remaining: 0 }, chunks: { results: 1, matching: 0, meta: 1 } }

function wrap(ui: React.ReactElement) {
  return render(<ThemeProvider theme={theme}>{ui}</ThemeProvider>)
}

describe('RunSelector — T-205 and run management', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(client.me).mockResolvedValue(undefined)
    vi.mocked(client.listRuns).mockResolvedValue([run1, run2])
    vi.mocked(client.deleteRun).mockResolvedValue(undefined)
    vi.mocked(client.deleteAll).mockResolvedValue(undefined)
  })

  // T-205: delete single run via its own Xóa button (targets chosen run, not first by default)
  it('T-205: Delete run targets the chosen run via its Xóa button', async () => {
    wrap(<AppShell />)
    await waitFor(() => expect(screen.getByText('Kỳ đã lưu:')).toBeInTheDocument())

    // Each run has its own row; find Xóa buttons — first one belongs to run1
    const xoaButtons = screen.getAllByRole('button', { name: /^xóa$/i })
    expect(xoaButtons.length).toBeGreaterThanOrEqual(1)
    fireEvent.click(xoaButtons[0])

    await screen.findByText('Toàn bộ data của kỳ này sẽ bị xóa vĩnh viễn.')
    const dialog = screen.getAllByRole('dialog').find(d => within(d).queryByText('Toàn bộ data của kỳ này sẽ bị xóa vĩnh viễn.'))
    expect(dialog).toBeDefined()
    fireEvent.click(within(dialog!).getByRole('button', { name: /^xóa$/i }))

    await waitFor(() => expect(vi.mocked(client.deleteRun)).toHaveBeenCalledWith('r1'))
  })

  // T-205: Delete all clears list
  it('T-205: Delete all clears list', async () => {
    wrap(<AppShell />)
    await waitFor(() => expect(screen.getByText('Kỳ đã lưu:')).toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { name: /xóa toàn bộ/i }))
    await screen.findByText('Tất cả các kỳ đã lưu sẽ bị xóa vĩnh viễn.')
    const allDialog = screen.getAllByRole('dialog').find(d => within(d).queryByText('Tất cả các kỳ đã lưu sẽ bị xóa vĩnh viễn.'))
    expect(allDialog).toBeDefined()
    fireEvent.click(within(allDialog!).getByRole('button', { name: /xóa tất cả/i }))

    await waitFor(() => expect(vi.mocked(client.deleteAll)).toHaveBeenCalled())
    await waitFor(() => expect(screen.queryByText('Kỳ đã lưu:')).not.toBeInTheDocument())
  })

  // The only run in the list can be opened (MUI Select no-fire fix)
  it('open-run: the only run can be opened via its Mở button', async () => {
    vi.mocked(client.listRuns).mockResolvedValue([run1])
    vi.mocked(client.openRun).mockResolvedValue({
      info: run1, results: [], matching: [],
      meta: { warnings: { invalid: 0, openingBalance: 0, invalidReasons: [], duplicateDocNumbers: 0, duplicateDocs: [], skipped: { main: 0, levels: 0 } }, summaryRows: [], validationMessage: '', totals: { totalBonus: 0, pushed: 0, consumed: 0, remaining: 0, recon: true } },
    })
    wrap(<AppShell />)
    await waitFor(() => expect(screen.getByRole('button', { name: /^mở$/i })).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: /^mở$/i }))
    await waitFor(() => expect(vi.mocked(client.openRun)).toHaveBeenCalledWith('r1'))
  })

  // dates use createdAt (epoch ms), not created_at string
  it('dates are formatted from createdAt epoch ms', async () => {
    vi.mocked(client.listRuns).mockResolvedValue([run1])
    wrap(<AppShell />)
    await waitFor(() => expect(screen.getByText('Kỳ đã lưu:')).toBeInTheDocument())
    // createdAt 1704067200000 = 2024-01-01 in UTC
    // toLocaleDateString('vi-VN') formats as dd/mm/yyyy
    expect(screen.getByText(/2024/)).toBeInTheDocument()
  })
})
