/**
 * RunListPage tests: sort, search, Mở/Xuất/Xóa, Xóa toàn bộ, empty state, back navigation.
 */
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { vi, describe, it, expect } from 'vitest'
import { ThemeProvider } from '@mui/material/styles'
import { theme } from '../../theme'
import RunListPage from './RunListPage'
import type { RunInfo } from '../../api/types'

const run1: RunInfo = { id: 'r1', name: 'Kỳ tháng 1', period: '2024-01', createdAt: 1704067200000,
  summary: { rows: 10, customers: 2, totalBonus: 500000, bonus1: 300000, bonus2: 200000, bonus3: 0, pushed: 500000, consumed: 500000, remaining: 0 },
  chunks: { results: 1, matching: 0, meta: 1 } }
const run2: RunInfo = { id: 'r2', name: 'Kỳ tháng 3', period: '2024-03', createdAt: 1709251200000,
  summary: { rows: 5, customers: 1, totalBonus: 100000, bonus1: 100000, bonus2: 0, bonus3: 0, pushed: 100000, consumed: 100000, remaining: 0 },
  chunks: { results: 1, matching: 0, meta: 1 } }

function mkProps(extra?: Partial<Parameters<typeof RunListPage>[0]>) {
  return { runs: [run1, run2], onOpen: vi.fn(), onExport: vi.fn(), onDelete: vi.fn(), onDeleteAll: vi.fn(), onClose: vi.fn(), ...extra }
}

function wrap(ui: React.ReactElement) {
  return render(<ThemeProvider theme={theme}>{ui}</ThemeProvider>)
}

describe('RunListPage', () => {
  it('renders run names and periods', () => {
    wrap(<RunListPage {...mkProps()} />)
    expect(screen.getByText('Kỳ tháng 1')).toBeInTheDocument()
    expect(screen.getByText('2024-01')).toBeInTheDocument()
    expect(screen.getByText('Kỳ tháng 3')).toBeInTheDocument()
  })

  it('shows summary columns (rows, customers, bonus)', () => {
    wrap(<RunListPage {...mkProps()} />)
    expect(screen.getByText('10')).toBeInTheDocument()
    expect(screen.getByText('2')).toBeInTheDocument()
  })

  it('empty state shows Vietnamese message', () => {
    wrap(<RunListPage {...mkProps({ runs: [] })} />)
    expect(screen.getByText(/chưa có kỳ nào/i)).toBeInTheDocument()
  })

  it('Mở button calls onOpen with run id', () => {
    const onOpen = vi.fn()
    wrap(<RunListPage {...mkProps({ onOpen })} />)
    const moButtons = screen.getAllByRole('button', { name: /^mở$/i })
    fireEvent.click(moButtons[0])
    expect(onOpen).toHaveBeenCalledWith(expect.any(String))
  })

  it('Xuất button calls onExport with run id', () => {
    const onExport = vi.fn()
    wrap(<RunListPage {...mkProps({ onExport })} />)
    const xuatButtons = screen.getAllByRole('button', { name: /^xuất$/i })
    fireEvent.click(xuatButtons[0])
    expect(onExport).toHaveBeenCalledWith(expect.any(String))
  })

  it('Xóa button opens confirm dialog, confirms calls onDelete', async () => {
    const onDelete = vi.fn()
    wrap(<RunListPage {...mkProps({ onDelete })} />)
    const xoaButtons = screen.getAllByRole('button', { name: /^xóa$/i })
    fireEvent.click(xoaButtons[0])
    await screen.findByText(/toàn bộ data của kỳ này/i)
    const dialog = screen.getAllByRole('dialog').find(d => within(d).queryByText(/toàn bộ data/i))
    fireEvent.click(within(dialog!).getByRole('button', { name: /^xóa$/i }))
    expect(onDelete).toHaveBeenCalledWith(expect.any(String))
  })

  it('Hủy on delete dialog does NOT call onDelete', async () => {
    const onDelete = vi.fn()
    wrap(<RunListPage {...mkProps({ onDelete })} />)
    fireEvent.click(screen.getAllByRole('button', { name: /^xóa$/i })[0])
    await screen.findByText(/toàn bộ data của kỳ này/i)
    const dialog = screen.getAllByRole('dialog').find(d => within(d).queryByText(/toàn bộ data/i))
    fireEvent.click(within(dialog!).getByRole('button', { name: /hủy/i }))
    expect(onDelete).not.toHaveBeenCalled()
  })

  it('Xóa toàn bộ with confirm calls onDeleteAll', async () => {
    const onDeleteAll = vi.fn()
    wrap(<RunListPage {...mkProps({ onDeleteAll })} />)
    fireEvent.click(screen.getByRole('button', { name: /xóa toàn bộ/i }))
    await screen.findByText(/tất cả các kỳ đã lưu/i)
    const dialog = screen.getAllByRole('dialog').find(d => within(d).queryByText(/tất cả các kỳ/i))
    fireEvent.click(within(dialog!).getByRole('button', { name: /xóa tất cả/i }))
    expect(onDeleteAll).toHaveBeenCalled()
  })

  it('search by name filters runs', () => {
    wrap(<RunListPage {...mkProps()} />)
    fireEvent.change(screen.getByRole('textbox', { name: /tìm theo tên/i }), { target: { value: 'tháng 1' } })
    expect(screen.getByText('Kỳ tháng 1')).toBeInTheDocument()
    expect(screen.queryByText('Kỳ tháng 3')).not.toBeInTheDocument()
  })

  it('sort by period button sorts descending by period', async () => {
    wrap(<RunListPage {...mkProps()} />)
    fireEvent.click(screen.getByRole('button', { name: /theo kỳ/i }))
    await waitFor(() => {
      const cells = screen.getAllByRole('cell')
      const names = cells.map(c => c.textContent)
      const idx1 = names.findIndex(n => n?.includes('Kỳ tháng 3'))
      const idx2 = names.findIndex(n => n?.includes('Kỳ tháng 1'))
      expect(idx1).toBeLessThan(idx2) // 2024-03 comes first (descending)
    })
  })

  it('back button calls onClose', () => {
    const onClose = vi.fn()
    wrap(<RunListPage {...mkProps({ onClose })} />)
    fireEvent.click(screen.getByRole('button', { name: /quay lại/i }))
    expect(onClose).toHaveBeenCalled()
  })

  it('Xóa toàn bộ disabled when no runs', () => {
    wrap(<RunListPage {...mkProps({ runs: [] })} />)
    expect(screen.getByRole('button', { name: /xóa toàn bộ/i })).toBeDisabled()
  })
})
