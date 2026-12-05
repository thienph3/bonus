/**
 * ColumnGuideDialog tests: TK 131 notice, full column names, no abbreviations, mốc labels.
 */
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { vi, describe, it, expect } from 'vitest'
import { ThemeProvider } from '@mui/material/styles'
import { theme } from '../theme'
import ColumnGuideDialog from './ColumnGuideDialog'

vi.mock('write-excel-file/browser', async () => import('write-excel-file/node'))

function wrap(open = true) {
  return render(
    <ThemeProvider theme={theme}>
      <ColumnGuideDialog open={open} onClose={vi.fn()} />
    </ThemeProvider>
  )
}

describe('ColumnGuideDialog', () => {
  it('shows TK 131 notice', () => {
    wrap()
    expect(screen.getAllByText(/TK 131/)[0]).toBeInTheDocument()
    expect(screen.getAllByText(/phải thu khách hàng/i)[0]).toBeInTheDocument()
  })

  it('shows full column names in Data tab', () => {
    wrap()
    expect(screen.getAllByText('Mã vụ việc')[0]).toBeInTheDocument()
    expect(screen.getAllByText('Kỳ hạn thanh toán')[0]).toBeInTheDocument()
    expect(screen.getAllByText('Hình thức bán')[0]).toBeInTheDocument()
    expect(screen.getAllByText('Mã khách hàng')[0]).toBeInTheDocument()
  })

  it('level_config tab shows mốc labels (not "tier")', async () => {
    wrap()
    fireEvent.click(screen.getByRole('tab', { name: /level_config/i }))
    await waitFor(() => {
      expect(screen.getAllByText(/mốc 1/i).length).toBeGreaterThan(0)
      expect(screen.getAllByText(/mốc 2/i).length).toBeGreaterThan(0)
      expect(screen.getAllByText(/mốc 3/i).length).toBeGreaterThan(0)
      expect(screen.queryByText(/\btier\b/i)).not.toBeInTheDocument()
    })
  })

  it('level_config tab uses "Khớp với" (not "Match với")', async () => {
    wrap()
    fireEvent.click(screen.getByRole('tab', { name: /level_config/i }))
    await waitFor(() => {
      expect(screen.queryByText(/Match với/)).not.toBeInTheDocument()
      expect(screen.getAllByText(/Khớp với/)[0]).toBeInTheDocument()
    })
  })

  it('bonus_rates tab is present and shows seasonal_code and sales_method columns', async () => {
    wrap()
    fireEvent.click(screen.getByRole('tab', { name: /bonus_rates/i }))
    await waitFor(() => {
      expect(screen.getByText('seasonal_code')).toBeInTheDocument()
      expect(screen.getByText('sales_method')).toBeInTheDocument()
    })
  })

  it('bonus_rates tab explains wildcard', async () => {
    wrap()
    fireEvent.click(screen.getByRole('tab', { name: /bonus_rates/i }))
    await waitFor(() => {
      expect(screen.getAllByText(/wildcard/i).length).toBeGreaterThan(0)
    })
  })
})
