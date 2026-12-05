/**
 * Security review W3: the debug dialog must render a bounded number of groups and row lines even when a crafted
 * workbook gives one customer thousands of groups (distinct seasonal codes) or thousands of invalid rows.
 */
import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import { ThemeProvider } from '@mui/material/styles'
import { theme } from '../../theme'
import TraceBody, { GROUPS_PER_PAGE, ROW_CAP } from './TraceBody'
import { traceCustomer } from '../../core/trace'
import type { PipelineRow } from '../../core/pipeline'

function row(i: number, over: Partial<PipelineRow>): PipelineRow {
  return {
    id: `r${i}`, mainDataId: `m${i}`, originalIdx: i, sourceRow: i + 2, sortedIdx: i, type: 0,
    bonusDecrease: 1000, nonBonusDecrease: 0, bonusIncrease: 0, nonBonusIncrease: 0,
    paymentDueDate: 0, paymentDueDate1: null, paymentDueDate2: null, paymentDueDate3: null, bonus1: 0, bonus2: 0, bonus3: 0,
    calculateStatus: 'valid', calculateMessage: '', idx: null, customerCode: 'KH001', customerName: null, branch: 'HN',
    seasonalCode: 'VV001', documentNumber: `CT${i}`, documentDate: null, description: null, correspondingAccount: null,
    increase: null, decrease: 1000, adjustIncrease: null, adjustDecrease: null, endAmount: null, paymentPeriod: 30, code: null,
    salesMethod: 'TT', ...over,
  }
}

const wrap = (rows: PipelineRow[]) =>
  render(<ThemeProvider theme={theme}><TraceBody trace={traceCustomer(rows, 'KH001')} /></ThemeProvider>)

describe('TraceBody bounds', () => {
  it('2,000 groups for one customer: only one page of groups is rendered', () => {
    wrap(Array.from({ length: 2000 }, (_, i) => row(i, { seasonalCode: `VV${i}` })))
    expect(screen.getAllByText(/^Chi nhánh:/)).toHaveLength(GROUPS_PER_PAGE)
    expect(screen.getByText(/2\.000 nhóm/)).toBeInTheDocument()
  })

  it('2,000 invalid rows: at most ROW_CAP lines plus a "+N dòng khác" line', () => {
    const rows = Array.from({ length: 2000 }, (_, i) =>
      row(i, { sortedIdx: null, calculateStatus: 'invalid', calculateMessage: 'Payment period is null' }))
    wrap(rows)
    expect(screen.getAllByText(/Thiếu kỳ hạn thanh toán/)).toHaveLength(ROW_CAP)
    expect(screen.getByText(/\+1\.900 dòng khác/)).toBeInTheDocument()
  })
})
