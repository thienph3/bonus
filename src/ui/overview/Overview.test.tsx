/**
 * Overview component tests: summary cards, empty count highlighting,
 * field tables with 'còn N giá trị khác', look-alike warnings, level coverage.
 */
import { render, screen, fireEvent } from '@testing-library/react'
import { vi, describe, it, expect } from 'vitest'
import { ThemeProvider } from '@mui/material/styles'
import { theme } from '../../theme'
import OverviewView from './OverviewView'
import type { DataProfile } from '../../core/profile'

vi.mock('write-excel-file/browser', async () => import('write-excel-file/node'))

function makeProfile(overrides: Partial<DataProfile> = {}): DataProfile {
  return {
    rowCount: 100, distinctCustomers: 20, distinctBranches: 3,
    dateRange: { min: null, max: null }, totalIncrease: 1000, totalDecrease: 500,
    fields: {
      seasonalCode: { values: [{ value: 'VV001', count: 80 }, { value: 'VV002', count: 20 }], more: 0, moreRows: 0 },
      salesMethod: { values: [{ value: 'Trực tiếp', count: 90 }], more: 5, moreRows: 10 },
      branch: { values: [], more: 0, moreRows: 0 },
      correspondingAccount: { values: [], more: 0, moreRows: 0 },
      paymentPeriod: { values: [], more: 0, moreRows: 0 },
    },
    emptyCounts: { documentNumber: 0, documentDate: 0, paymentPeriod: 0, seasonalCode: 0, salesMethod: 0, customerCode: 0, branch: 0 },
    lookAlikes: {
      seasonalCode: { groups: [{ normalized: 'vv001', spellings: [{ value: 'VV001', count: 80 }, { value: 'vv001', count: 1 }], spellingsMore: 0 }], more: 0 },
      salesMethod: { groups: [], more: 0 }, branch: { groups: [], more: 0 }, correspondingAccount: { groups: [], more: 0 }, paymentPeriod: { groups: [], more: 0 },
    },
    levelCoverage: { pairsWithNoLevel: [], pairsWithNoLevelMore: 0, belowPeriodRows: [], belowPeriodRowsMore: 0 },
    levelConfigSummary: { rowCount: 5, seasonalCodes: ['VV001'], seasonalCodesMore: 0 },
    holidaySummary: { count: 10, dateRange: { min: null, max: null } },
    ...overrides,
  }
}

function wrap(profile: DataProfile, onExportIssues?: () => void, onMerge?: () => void) {
  return render(
    <ThemeProvider theme={theme}>
      <OverviewView profile={profile} onCalculate={vi.fn()} onNewFile={vi.fn()}
        onExportIssues={onExportIssues} onMerge={onMerge} />
    </ThemeProvider>
  )
}

describe('OverviewView', () => {
  it('shows "Tổng quan dữ liệu" heading', () => {
    wrap(makeProfile())
    expect(screen.getByText('Tổng quan dữ liệu')).toBeInTheDocument()
  })

  it('shows Tính toán and Chọn file khác buttons', () => {
    wrap(makeProfile())
    expect(screen.getByRole('button', { name: /tính toán/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /chọn file khác/i })).toBeInTheDocument()
  })

  it('shows row count, customer count in summary cards', () => {
    wrap(makeProfile())
    expect(screen.getByText('100')).toBeInTheDocument()
    expect(screen.getAllByText('Số dòng').length).toBeGreaterThanOrEqual(1)
  })

  it('highlights non-zero empty count cells', () => {
    const profile = makeProfile({ emptyCounts: { documentNumber: 5, documentDate: 0, paymentPeriod: 0, seasonalCode: 0, salesMethod: 0, customerCode: 0, branch: 0 } })
    wrap(profile)
    expect(screen.getByText('5')).toBeInTheDocument()
  })

  it('zero empty counts: all show 0 without warning style trigger', () => {
    wrap(makeProfile())
    expect(screen.getByText('Trường bắt buộc — ô trống')).toBeInTheDocument()
  })

  it('shows look-alike warning with "có thể trùng"', () => {
    wrap(makeProfile())
    expect(screen.getAllByText(/có thể trùng/)[0]).toBeInTheDocument()
    expect(screen.getByText(/VV001.*vv001|vv001.*VV001/)).toBeInTheDocument()
  })

  it('shows field value table for mã vụ việc', () => {
    wrap(makeProfile())
    expect(screen.getByText('VV001')).toBeInTheDocument()
    expect(screen.getByText('VV002')).toBeInTheDocument()
  })

  it('shows quality score badge when qualityScore is set', () => {
    const profile = makeProfile({ qualityScore: 'green' })
    wrap(profile)
    expect(screen.getByText(/Dữ liệu tốt/i)).toBeInTheDocument()
  })

  it('shows yellow quality score badge for warnings', () => {
    const profile = makeProfile({ qualityScore: 'yellow' })
    wrap(profile)
    expect(screen.getByText(/Có cảnh báo/i)).toBeInTheDocument()
  })

  it('shows red quality score badge for errors', () => {
    const profile = makeProfile({ qualityScore: 'red' })
    wrap(profile)
    expect(screen.getByText(/Có lỗi nghiêm trọng/i)).toBeInTheDocument()
  })

  it('shows issues export button when onExportIssues prop is provided', () => {
    wrap(makeProfile(), vi.fn())
    expect(screen.getByRole('button', { name: /xuất danh sách dòng cần sửa/i })).toBeInTheDocument()
  })

  it('issues export button calls onExportIssues when clicked', () => {
    const onExportIssues = vi.fn()
    wrap(makeProfile(), onExportIssues)
    fireEvent.click(screen.getByRole('button', { name: /xuất danh sách dòng cần sửa/i }))
    expect(onExportIssues).toHaveBeenCalledOnce()
  })

  it('does not show issues export button when prop is absent', () => {
    wrap(makeProfile())
    expect(screen.queryByRole('button', { name: /xuất danh sách/i })).not.toBeInTheDocument()
  })

  it('shows "Xem thêm" button when field has more than 10 values', () => {
    const manyValues = Array.from({ length: 15 }, (_, i) => ({ value: `VAL${i}`, count: i + 1 }))
    const profile = makeProfile({ fields: {
      ...makeProfile().fields,
      seasonalCode: { values: manyValues, more: 0, moreRows: 0 },
    }})
    wrap(profile)
    expect(screen.getAllByRole('button', { name: /xem thêm/i }).length).toBeGreaterThan(0)
  })

  it('shows "Xem thêm" and clicking it reveals all values', () => {
    const manyValues = Array.from({ length: 12 }, (_, i) => ({ value: `CODE${i}`, count: i + 1 }))
    const profile = makeProfile({ fields: {
      ...makeProfile().fields,
      seasonalCode: { values: manyValues, more: 0, moreRows: 0 },
    }})
    wrap(profile)
    // CODE10 and CODE11 should not be visible initially (past 10)
    expect(screen.queryByText('CODE11')).not.toBeInTheDocument()
    // Click "Xem thêm" in seasonalCode table
    const xemThemBtns = screen.getAllByRole('button', { name: /xem thêm/i })
    fireEvent.click(xemThemBtns[0])
    expect(screen.getByText('CODE11')).toBeInTheDocument()
  })

  it('shows merge "Gộp…" button for look-alike groups when onMerge is provided', () => {
    wrap(makeProfile(), undefined, vi.fn())
    expect(screen.getAllByRole('button', { name: /gộp/i }).length).toBeGreaterThan(0)
  })

  it('does not show "Gộp…" button when onMerge is absent', () => {
    wrap(makeProfile())
    expect(screen.queryByRole('button', { name: /gộp/i })).not.toBeInTheDocument()
  })

  it('shows rates found info when ratesFound > 0', () => {
    const profile = makeProfile({ ratesFound: 3, noRateCount: 0 })
    wrap(profile)
    expect(screen.getByText(/3 quy tắc/)).toBeInTheDocument()
  })

  it('shows no-rate warning when noRateCount > 0', () => {
    const profile = makeProfile({ ratesFound: 2, noRateCount: 5 })
    wrap(profile)
    expect(screen.getByText(/5 dòng không có tỷ lệ/)).toBeInTheDocument()
  })
})
