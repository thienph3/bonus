/**
 * SummaryCards tests: new Vietnamese labels (Số dòng, Tổng tiền đủ ĐK thưởng, Đủ ĐK mốc 1/2/3).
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

const result: PipelineResult = {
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
    wrap(<SummaryCards result={result} />)
    expect(screen.getByText('Số dòng')).toBeInTheDocument()
    expect(screen.queryByText('Records')).not.toBeInTheDocument()
  })

  it('shows "Tổng tiền đủ ĐK thưởng (chưa nhân %)"', () => {
    wrap(<SummaryCards result={result} />)
    expect(screen.getByText('Tổng tiền đủ ĐK thưởng (chưa nhân %)')).toBeInTheDocument()
    expect(screen.queryByText('Tổng thưởng')).not.toBeInTheDocument()
  })

  it('shows "Đủ ĐK mốc 1/2/3" instead of "Bonus 1/2/3"', () => {
    wrap(<SummaryCards result={result} />)
    expect(screen.getByText('Đủ ĐK mốc 1')).toBeInTheDocument()
    expect(screen.getByText('Đủ ĐK mốc 2')).toBeInTheDocument()
    expect(screen.getByText('Đủ ĐK mốc 3')).toBeInTheDocument()
    expect(screen.queryByText('Bonus 1')).not.toBeInTheDocument()
    expect(screen.queryByText('Bonus 2')).not.toBeInTheDocument()
    expect(screen.queryByText('Bonus 3')).not.toBeInTheDocument()
  })
})
