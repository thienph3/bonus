/**
 * When the debug panel switches customer, React may reuse the same TraceGroupView/StepList instances (same branch and
 * seasonal code). Their page state must then be clamped, or a shorter group shows an empty page with no pagination.
 */
import { render, screen, fireEvent, within } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import { ThemeProvider } from '@mui/material/styles'
import type { ReactElement } from 'react'
import { theme } from '../../theme'
import TraceGroupView from './TraceGroupView'
import StepList from './StepList'
import { traceCustomer } from '../../core/trace'
import type { PipelineRow } from '../../core/pipeline'

function decreaseRow(i: number, customerCode: string, doc: string): PipelineRow {
  return {
    id: `${customerCode}${i}`, mainDataId: `m${customerCode}${i}`, originalIdx: i, sourceRow: i + 2, sortedIdx: i, type: 0,
    bonusDecrease: 1000, nonBonusDecrease: 0, bonusIncrease: 0, nonBonusIncrease: 0,
    paymentDueDate: 0, paymentDueDate1: null, paymentDueDate2: null, paymentDueDate3: null, bonus1: 0, bonus2: 0, bonus3: 0,
    calculateStatus: 'valid', calculateMessage: '', idx: null, customerCode, customerName: null, branch: 'HN',
    seasonalCode: 'VV001', documentNumber: doc, documentDate: null, description: null, correspondingAccount: null,
    increase: null, decrease: 1000, adjustIncrease: null, adjustDecrease: null, endAmount: null, paymentPeriod: 30, code: null,
    salesMethod: 'TT',
  }
}

const longGroup = traceCustomer(Array.from({ length: 101 }, (_, i) => decreaseRow(i, 'KH001', `AA${i}`)), 'KH001').groups[0]
const shortGroup = traceCustomer([decreaseRow(0, 'KH002', 'BB000')], 'KH002').groups[0]
const wrap = (el: ReactElement) => <ThemeProvider theme={theme}>{el}</ThemeProvider>
const goToPage2 = () => fireEvent.click(within(screen.getAllByRole('navigation')[0]).getByRole('button', { name: /page 2/i }))

describe('debug page clamp on customer change', () => {
  it('sort table: page 2 of a long group, then a 1-row group shows that row', () => {
    const { rerender } = render(wrap(<TraceGroupView group={longGroup} />))
    goToPage2()
    expect(within(screen.getAllByRole('table')[0]).getByText('AA100')).toBeInTheDocument()
    rerender(wrap(<TraceGroupView group={shortGroup} />))
    expect(within(screen.getAllByRole('table')[0]).getByText('BB000')).toBeInTheDocument()
  })

  it('step list: page 2 of a long group, then a 1-row group shows that step', () => {
    const { rerender } = render(wrap(<StepList steps={longGroup.steps} />))
    goToPage2()
    expect(screen.getAllByText(/AA100/).length).toBeGreaterThan(0)
    rerender(wrap(<StepList steps={shortGroup.steps} />))
    expect(screen.getAllByText(/BB000/).length).toBeGreaterThan(0)
  })
})
