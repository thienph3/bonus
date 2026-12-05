/**
 * Run management integration tests (formerly RunSelector.test.tsx):
 * - "Các kỳ đã lưu" button in AppBar shows RunListPage
 * - T-205: delete single run via Xóa, delete all via Xóa toàn bộ
 * - Open run via Mở navigates to preview
 * - RunListPage closes on back button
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

const run1: RunInfo = { id: 'r1', name: 'Kỳ 1', period: '2024-01', createdAt: 1704067200000,
  summary: { rows: 10, customers: 2, totalBonus: 500000, bonus1: 500000, bonus2: 0, bonus3: 0, pushed: 500000, consumed: 500000, remaining: 0 },
  chunks: { results: 1, matching: 0, meta: 1 } }
const run2: RunInfo = { id: 'r2', name: 'Kỳ 2', period: '2024-02', createdAt: 1706745600000,
  summary: { rows: 5, customers: 1, totalBonus: 200000, bonus1: 200000, bonus2: 0, bonus3: 0, pushed: 200000, consumed: 200000, remaining: 0 },
  chunks: { results: 1, matching: 0, meta: 1 } }

function wrap(ui: React.ReactElement) {
  return render(<ThemeProvider theme={theme}>{ui}</ThemeProvider>)
}

describe('Run management integration via AppBar button', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(client.me).mockResolvedValue(undefined)
    vi.mocked(client.listRuns).mockResolvedValue([run1, run2])
    vi.mocked(client.deleteRun).mockResolvedValue(undefined)
    vi.mocked(client.deleteAll).mockResolvedValue(undefined)
  })

  it('"Các kỳ đã lưu" button is in the AppBar toolbar', async () => {
    wrap(<AppShell />)
    await waitFor(() => expect(screen.getByRole('button', { name: /các kỳ đã lưu/i })).toBeInTheDocument())
  })

  it('clicking "Các kỳ đã lưu" opens the RunListPage showing run names', async () => {
    wrap(<AppShell />)
    await waitFor(() => screen.getByRole('button', { name: /các kỳ đã lưu/i }))
    fireEvent.click(screen.getByRole('button', { name: /các kỳ đã lưu/i }))
    await waitFor(() => expect(screen.getByText('Kỳ 1')).toBeInTheDocument())
    expect(screen.getByText('Kỳ 2')).toBeInTheDocument()
  })

  it('RunListPage back button returns to initial view', async () => {
    wrap(<AppShell />)
    await waitFor(() => screen.getByRole('button', { name: /các kỳ đã lưu/i }))
    fireEvent.click(screen.getByRole('button', { name: /các kỳ đã lưu/i }))
    await waitFor(() => screen.getByRole('button', { name: /quay lại/i }))
    fireEvent.click(screen.getByRole('button', { name: /quay lại/i }))
    await waitFor(() => expect(screen.queryByText('Kỳ 1')).not.toBeInTheDocument())
  })

  // T-205: delete single run
  it('T-205: Xóa single run from RunListPage calls deleteRun', async () => {
    wrap(<AppShell />)
    await waitFor(() => screen.getByRole('button', { name: /các kỳ đã lưu/i }))
    fireEvent.click(screen.getByRole('button', { name: /các kỳ đã lưu/i }))
    await waitFor(() => screen.getByText('Kỳ 1'))
    const xoaButtons = screen.getAllByRole('button', { name: /^xóa$/i })
    fireEvent.click(xoaButtons[0])
    await screen.findByText(/toàn bộ data của kỳ này/i)
    const dialog = screen.getAllByRole('dialog').find(d => within(d).queryByText(/toàn bộ data/i))
    fireEvent.click(within(dialog!).getByRole('button', { name: /^xóa$/i }))
    await waitFor(() => expect(vi.mocked(client.deleteRun)).toHaveBeenCalled())
  })

  // T-205: delete all
  it('T-205: Xóa toàn bộ from RunListPage calls deleteAll', async () => {
    wrap(<AppShell />)
    await waitFor(() => screen.getByRole('button', { name: /các kỳ đã lưu/i }))
    fireEvent.click(screen.getByRole('button', { name: /các kỳ đã lưu/i }))
    await waitFor(() => screen.getByText('Kỳ 1'))
    fireEvent.click(screen.getByRole('button', { name: /xóa toàn bộ/i }))
    await screen.findByText(/tất cả các kỳ đã lưu/i)
    const dialog = screen.getAllByRole('dialog').find(d => within(d).queryByText(/tất cả các kỳ/i))
    fireEvent.click(within(dialog!).getByRole('button', { name: /xóa tất cả/i }))
    await waitFor(() => expect(vi.mocked(client.deleteAll)).toHaveBeenCalled())
  })

  it('Mở from RunListPage calls openRun', async () => {
    vi.mocked(client.listRuns).mockResolvedValue([run1])
    vi.mocked(client.openRun).mockResolvedValue({
      info: run1, results: [], matching: [],
      meta: { warnings: { invalid: 0, openingBalance: 0, invalidReasons: [], duplicateDocNumbers: 0, duplicateDocs: [], skipped: { main: 0, levels: 0 } }, summaryRows: [], validationMessage: '', totals: { totalBonus: 0, pushed: 0, consumed: 0, remaining: 0, recon: true } },
    })
    wrap(<AppShell />)
    await waitFor(() => screen.getByRole('button', { name: /các kỳ đã lưu/i }))
    fireEvent.click(screen.getByRole('button', { name: /các kỳ đã lưu/i }))
    await waitFor(() => screen.getByRole('button', { name: /^mở$/i }))
    fireEvent.click(screen.getByRole('button', { name: /^mở$/i }))
    await waitFor(() => expect(vi.mocked(client.openRun)).toHaveBeenCalledWith('r1'))
  })

  it('dates formatted from createdAt epoch ms (not "Kỳ đã lưu:" bar)', async () => {
    vi.mocked(client.listRuns).mockResolvedValue([run1])
    wrap(<AppShell />)
    await waitFor(() => screen.getByRole('button', { name: /các kỳ đã lưu/i }))
    fireEvent.click(screen.getByRole('button', { name: /các kỳ đã lưu/i }))
    // Date column from createdAt 1704067200000 (2024-01-01) should show year 2024
    await waitFor(() => {
      const cells = screen.getAllByRole('cell')
      expect(cells.some(c => /2024/.test(c.textContent ?? ''))).toBe(true)
    })
  })

  it('no horizontal "Kỳ đã lưu:" bar on the main page', async () => {
    wrap(<AppShell />)
    await waitFor(() => screen.getByRole('button', { name: /các kỳ đã lưu/i }))
    expect(screen.queryByText('Kỳ đã lưu:')).not.toBeInTheDocument()
  })
})
