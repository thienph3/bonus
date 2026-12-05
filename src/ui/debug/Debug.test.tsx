/**
 * Debug panel tests: search by code and name, sort table in sortedIdx order,
 * pagination, tier reason shown, incomplete message, invalid/opening-balance rows.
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

function mkIncreaseRow(overrides: Partial<PipelineRow>): PipelineRow {
  return mkRow({ id: 'r2', sortedIdx: 1, type: 1, bonusDecrease: 0, bonusIncrease: 500, decrease: null, increase: 500, documentNumber: 'CT002', ...overrides })
}

function wrap(rows: PipelineRow[]) {
  return render(<ThemeProvider theme={theme}><DebugPanel rows={rows} /></ThemeProvider>)
}

function wrapWithRates(rows: PipelineRow[]) {
  const rates = [{ seasonalCode: 'VV001', salesMethod: 'TT', rate1: 1, rate2: 0.5, rate3: 0.2 }]
  return render(<ThemeProvider theme={theme}><DebugPanel rows={rows} rates={rates} /></ThemeProvider>)
}

describe('DebugPanel', () => {
  it('renders "Xem chi tiết khách hàng" button', () => {
    wrap([])
    expect(screen.getByRole('button', { name: /xem chi tiết/i })).toBeInTheDocument()
  })

  it('opens dialog on button click', async () => {
    wrap([])
    fireEvent.click(screen.getByRole('button', { name: /xem chi tiết/i }))
    await waitFor(() => expect(screen.getByText('Chi tiết khách hàng')).toBeInTheDocument())
  })

  it('search by code — select customer shows trace', async () => {
    const rows = [mkRow({}), mkIncreaseRow({})]
    wrap(rows)
    fireEvent.click(screen.getByRole('button', { name: /xem chi tiết/i }))
    await waitFor(() => screen.getByRole('combobox'))
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'KH001' } })
    await waitFor(() => {
      const opts = screen.getAllByRole('option')
      fireEvent.click(opts[0])
    })
    await waitFor(() => expect(screen.getByText(/HN/)).toBeInTheDocument())
  })

  it('search by name — customer name appears in option label', async () => {
    const rows = [mkRow({})]
    wrap(rows)
    fireEvent.click(screen.getByRole('button', { name: /xem chi tiết/i }))
    await waitFor(() => screen.getByRole('combobox'))
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'Khách Hàng A' } })
    await waitFor(() => {
      const opts = screen.queryAllByRole('option')
      expect(opts.length).toBeGreaterThan(0)
    })
  })

  it('sort table shows rows in sortedIdx order', async () => {
    // Row with sortedIdx=1 should appear after row with sortedIdx=0
    const r0 = mkRow({ sortedIdx: 0, documentNumber: 'CT-FIRST' })
    const r1 = mkIncreaseRow({ sortedIdx: 1, documentNumber: 'CT-SECOND' })
    const rows = [r1, r0] // deliberately out of order — trace should sort by sortedIdx
    wrap(rows)
    fireEvent.click(screen.getByRole('button', { name: /xem chi tiết/i }))
    await waitFor(() => screen.getByRole('combobox'))
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'KH001' } })
    await waitFor(() => { const opts = screen.getAllByRole('option'); fireEvent.click(opts[0]) })
    await waitFor(() => {
      const cells = screen.getAllByRole('cell', { name: /CT-FIRST|CT-SECOND/ })
      const texts = cells.map(c => c.textContent)
      const firstIdx = texts.findIndex(t => t?.includes('CT-FIRST'))
      const secondIdx = texts.findIndex(t => t?.includes('CT-SECOND'))
      expect(firstIdx).toBeLessThan(secondIdx)
    })
  })

  it('shows incomplete message when rows lack sortedIdx', async () => {
    // A valid row with sortedIdx=null triggers incomplete
    const incompleteRow = mkRow({ sortedIdx: null, type: 0 })
    wrap([incompleteRow])
    fireEvent.click(screen.getByRole('button', { name: /xem chi tiết/i }))
    await waitFor(() => screen.getByRole('combobox'))
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'KH001' } })
    await waitFor(() => { const opts = screen.getAllByRole('option'); fireEvent.click(opts[0]) })
    await waitFor(() => expect(screen.getByText(/lưu trước khi có tính năng chi tiết/i)).toBeInTheDocument())
  })

  it('shows tier reason in step list', async () => {
    const d1 = 20000
    const p1 = 20010
    const decreaseRow = mkRow({ sortedIdx: 0, documentNumber: 'DEC001', documentDate: d1, bonusDecrease: 500 })
    const increaseRow = mkIncreaseRow({ sortedIdx: 1, documentNumber: 'INC001', documentDate: d1 + 5, bonusIncrease: 500, paymentDueDate1: p1, paymentDueDate2: p1 + 10, paymentDueDate3: p1 + 20 })
    wrap([decreaseRow, increaseRow])
    fireEvent.click(screen.getByRole('button', { name: /xem chi tiết/i }))
    await waitFor(() => screen.getByRole('combobox'))
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'KH001' } })
    await waitFor(() => { const opts = screen.getAllByRole('option'); fireEvent.click(opts[0]) })
    // Should show some tier-related text in the step list (matches or tier reason)
    await waitFor(() => {
      const allText = document.body.textContent ?? ''
      expect(allText).toMatch(/mốc 1|hạn mốc 1|→ mốc/i)
    })
  })

  it('name search: searching by name shows the correct customer', async () => {
    const rows = [mkRow({}), mkRow({ id: 'r9', customerCode: 'KH099', customerName: 'Nhà Phân Phối Z', documentNumber: 'Z001', sortedIdx: 0 })]
    wrap(rows)
    fireEvent.click(screen.getByRole('button', { name: /xem chi tiết/i }))
    await waitFor(() => screen.getByRole('combobox'))
    // Search by name
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'Nhà Phân Phối Z' } })
    // KH099 option must appear; click it
    await waitFor(() => {
      const opts = screen.queryAllByRole('option')
      const kh099 = opts.find(o => /KH099/.test(o.textContent ?? ''))
      expect(kh099).toBeTruthy()
      fireEvent.click(kh099!)
    })
    // Trace for KH099 contains document Z001
    await waitFor(() => {
      expect(document.body.textContent).toMatch(/Z001/)
    })
  })

  it('shows invalid rows with messages', async () => {
    const invalidRow = mkRow({ calculateStatus: 'invalid', calculateMessage: 'Lỗi kiểm tra', sortedIdx: null, type: -1 })
    wrap([invalidRow])
    fireEvent.click(screen.getByRole('button', { name: /xem chi tiết/i }))
    await waitFor(() => screen.getByRole('combobox'))
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'KH001' } })
    await waitFor(() => { const opts = screen.getAllByRole('option'); fireEvent.click(opts[0]) })
    await waitFor(() => expect(screen.getByText(/Lỗi kiểm tra/)).toBeInTheDocument())
  })

  it('shows rate % column in FIFO table when rates provided', async () => {
    const rows = [mkRow({ rateKey: 'VV001,TT' }), mkIncreaseRow({ rateKey: 'VV001,TT' })]
    wrapWithRates(rows)
    fireEvent.click(screen.getByRole('button', { name: /xem chi tiết/i }))
    await waitFor(() => screen.getByRole('combobox'))
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'KH001' } })
    await waitFor(() => { const opts = screen.getAllByRole('option'); fireEvent.click(opts[0]) })
    await waitFor(() => expect(screen.getByText('Tỷ lệ %')).toBeInTheDocument())
    expect(screen.getAllByText(/1%\s*\/\s*0\.5%/).length).toBeGreaterThan(0)
  })
})
