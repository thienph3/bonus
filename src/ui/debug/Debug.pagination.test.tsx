/**
 * DebugPanel pagination tests: creates pages beyond 100 steps, page switching.
 */
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { vi, describe, it, expect } from 'vitest'
import { ThemeProvider } from '@mui/material/styles'
import { theme } from '../../theme'
import DebugPanel from './DebugPanel'
import type { PipelineRow } from '../../core/pipeline'

vi.mock('write-excel-file/browser', async () => import('write-excel-file/node'))

function mkRow(overrides: Partial<PipelineRow>): PipelineRow {
  return {
    id: 'r1', mainDataId: 'm1', originalIdx: 0, sourceRow: 2,
    sortedIdx: 0, type: 0,
    bonusDecrease: 1000, nonBonusDecrease: 0, bonusIncrease: 0, nonBonusIncrease: 0,
    paymentDueDate: 0, paymentDueDate1: null, paymentDueDate2: null, paymentDueDate3: null,
    bonus1: 0, bonus2: 0, bonus3: 0,
    calculateStatus: 'valid', calculateMessage: '',
    idx: null, customerCode: 'KH001', customerName: 'Khách Hàng A', branch: 'HN',
    seasonalCode: 'VV001', documentNumber: 'CT001', documentDate: null,
    description: null, correspondingAccount: null,
    increase: null, decrease: 1000, adjustIncrease: null, adjustDecrease: null, endAmount: null,
    paymentPeriod: 30, code: null, salesMethod: 'TT',
    ...overrides,
  }
}

function wrap(rows: PipelineRow[]) {
  return render(<ThemeProvider theme={theme}><DebugPanel rows={rows} /></ThemeProvider>)
}

describe('DebugPanel pagination', () => {
  it('creates second page when steps exceed 100', async () => {
    const rows: PipelineRow[] = []
    for (let i = 0; i < 101; i++) {
      rows.push(mkRow({ id: `r${i}`, sortedIdx: i, documentNumber: `DOC${i}`, bonusDecrease: i % 2 === 0 ? 100 : 0, type: 0 }))
    }
    wrap(rows)
    fireEvent.click(screen.getByRole('button', { name: /xem chi tiết/i }))
    await waitFor(() => screen.getByRole('combobox'))
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'KH001' } })
    await waitFor(() => { const opts = screen.getAllByRole('option'); fireEvent.click(opts[0]) })
    // Pagination renders at least one nav (there may be two: top and bottom)
    await waitFor(() => expect(screen.getAllByRole('navigation').length).toBeGreaterThanOrEqual(1))
  })

  it('page 2 shows step 101 (DOC100), page 1 shows DOC0', async () => {
    const rows: PipelineRow[] = []
    for (let i = 0; i < 101; i++) {
      rows.push(mkRow({ id: `r${i}`, sortedIdx: i, documentNumber: `DOC${String(i).padStart(3, '0')}` }))
    }
    wrap(rows)
    fireEvent.click(screen.getByRole('button', { name: /xem chi tiết/i }))
    await waitFor(() => screen.getByRole('combobox'))
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'KH001' } })
    await waitFor(() => { const opts = screen.getAllByRole('option'); fireEvent.click(opts[0]) })
    // Page 1: step #0 visible (sort table cell shows DOC000); step #100 not in sort table
    await waitFor(() => expect(screen.getAllByRole('navigation').length).toBeGreaterThanOrEqual(2))
    // Sort table page 1 shows DOC000 as a table cell
    expect(screen.getAllByRole('cell', { name: /DOC000/ })[0]).toBeInTheDocument()
    expect(screen.queryAllByRole('cell', { name: /DOC100/ })).toHaveLength(0)
    // Navigate step list to page 2: StepList navs are after the sort table nav
    const navs = screen.getAllByRole('navigation')
    // navs[0] = sort table, navs[1] = step list top
    fireEvent.click(navs[1].querySelectorAll('button')[2]!) // page 2
    await waitFor(() => expect(screen.getByText(/#100/)).toBeInTheDocument())
    // Step #0 should not be in the step cards on page 2
    expect(screen.queryByText(/#0 ·/)).not.toBeInTheDocument()
  })
})
