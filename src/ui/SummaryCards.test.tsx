/**
 * SummaryCards tests: new Vietnamese labels (Số dòng, Tổng tiền đủ ĐK thưởng, Đủ ĐK mốc 1/2/3)
 * and "Tiền thưởng cuối" cards when finalTotal is present in summary.
 */
import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import { ThemeProvider } from '@mui/material/styles'
import { theme } from '../theme'
import SummaryCards from './SummaryCards'
import type { PipelineResult } from '../core/pipeline'

function wrap(ui: React.ReactElement) {
  return render(<ThemeProvider theme={theme}>{ui}</ThemeProvider>)
}

const baseResult: PipelineResult = {
  rows: [{ id: '', mainDataId: '', originalIdx: 0, sourceRow: 0, type: 1,
    bonusDecrease: 0, nonBonusDecrease: 0, bonusIncrease: 0, nonBonusIncrease: 0,
    paymentDueDate: 0, paymentDueDate1: null, paymentDueDate2: null, paymentDueDate3: null,
    bonus1: 100, bonus2: 200, bonus3: 300,
    calculateStatus: 'valid', calculateMessage: '',
    idx: null, customerCode: 'C1', customerName: null, branch: '', seasonalCode: '',
    documentNumber: null, documentDate: null,
    description: null, correspondingAccount: null,
    increase: null, decrease: null, adjustIncrease: null, adjustDecrease: null, endAmount: null,
    paymentPeriod: null, code: null, salesMethod: '',
  }],
  matchingDetails: [],
  totals: { totalBonus: 600, pushed: 1000, consumed: 1000, remaining: 0, recon: true },
  warnings: { invalid: 0, openingBalance: 0, invalidReasons: [], duplicateDocNumbers: 0, duplicateDocs: [], skipped: { main: 0, levels: 0 } },
  summary: [{ customerCode: 'C1', customerName: '', records: 1, bonus1: 100, bonus2: 200, bonus3: 300, totalBonus: 600 }],
  validationMessage: '',
}

describe('SummaryCards labels', () => {
  it('shows "Số dòng" instead of "Records"', () => {
    wrap(<SummaryCards result={baseResult} />)
    expect(screen.getByText('Số dòng')).toBeInTheDocument()
    expect(screen.queryByText('Records')).not.toBeInTheDocument()
  })

  it('shows "Tổng tiền đủ ĐK thưởng (chưa nhân %)"', () => {
    wrap(<SummaryCards result={baseResult} />)
    expect(screen.getByText('Tổng tiền đủ ĐK thưởng (chưa nhân %)')).toBeInTheDocument()
    expect(screen.queryByText('Tổng thưởng')).not.toBeInTheDocument()
  })

  it('shows "Đủ ĐK mốc 1/2/3" instead of "Bonus 1/2/3"', () => {
    wrap(<SummaryCards result={baseResult} />)
    expect(screen.getByText('Đủ ĐK mốc 1')).toBeInTheDocument()
    expect(screen.getByText('Đủ ĐK mốc 2')).toBeInTheDocument()
    expect(screen.getByText('Đủ ĐK mốc 3')).toBeInTheDocument()
    expect(screen.queryByText('Bonus 1')).not.toBeInTheDocument()
  })
})

describe('SummaryCards final amounts', () => {
  it('shows "Tiền thưởng cuối" card when finalTotal is set', () => {
    const result: PipelineResult = {
      ...baseResult,
      summary: [{ customerCode: 'C1', customerName: '', records: 1, bonus1: 100, bonus2: 200, bonus3: 300, totalBonus: 600, final1: 10, final2: 20, final3: 30, finalTotal: 60 }],
    }
    wrap(<SummaryCards result={result} />)
    expect(screen.getByText('Tiền thưởng cuối')).toBeInTheDocument()
  })

  it('does not show "Tiền thưởng cuối" when no finals in summary', () => {
    wrap(<SummaryCards result={baseResult} />)
    expect(screen.queryByText('Tiền thưởng cuối')).not.toBeInTheDocument()
  })

  it('total final amount sums all customers finalTotal', () => {
    const result: PipelineResult = {
      ...baseResult,
      rows: [
        ...baseResult.rows,
        { ...baseResult.rows[0], id: 'r2', customerCode: 'C2' },
      ],
      summary: [
        { customerCode: 'C1', customerName: '', records: 1, bonus1: 100, bonus2: 200, bonus3: 300, totalBonus: 600, finalTotal: 60, final1: 10, final2: 20, final3: 30 },
        { customerCode: 'C2', customerName: '', records: 1, bonus1: 100, bonus2: 200, bonus3: 300, totalBonus: 600, finalTotal: 40, final1: 5, final2: 15, final3: 20 },
      ],
    }
    wrap(<SummaryCards result={result} />)
    // 60 + 40 = 100
    expect(screen.getByText('100')).toBeInTheDocument()
  })
})
