/**
 * CustomerTable tests: search, branch/seasonal filter, sort, pagination, row click, finalAmount slot.
 */
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { vi, describe, it, expect } from 'vitest'
import { ThemeProvider } from '@mui/material/styles'
import { theme } from '../../theme'
import CustomerTable from './CustomerTable'
import type { PipelineRow } from '../../core/pipeline'

function mkRow(overrides: Partial<PipelineRow>): PipelineRow {
  return {
    id: 'r1', mainDataId: 'm1', originalIdx: 0, sourceRow: 2, sortedIdx: 0, type: 0,
    bonusDecrease: 1000, nonBonusDecrease: 0, bonusIncrease: 0, nonBonusIncrease: 0,
    paymentDueDate: 0, paymentDueDate1: null, paymentDueDate2: null, paymentDueDate3: null,
    bonus1: 0, bonus2: 0, bonus3: 0, calculateStatus: 'valid', calculateMessage: '',
    idx: null, customerCode: 'KH001', customerName: 'Khách Hàng A', branch: 'HN',
    seasonalCode: 'VV001', documentNumber: 'CT001', documentDate: null,
    description: null, correspondingAccount: null,
    increase: null, decrease: 1000, adjustIncrease: null, adjustDecrease: null, endAmount: null,
    paymentPeriod: 30, code: null, salesMethod: 'TT',
    ...overrides,
  } as PipelineRow
}

function wrap(rows: PipelineRow[], onOpenCustomer = vi.fn(), getFinalAmount?: (c: string) => number | null) {
  return render(
    <ThemeProvider theme={theme}>
      <CustomerTable rows={rows} onOpenCustomer={onOpenCustomer} getFinalAmount={getFinalAmount} />
    </ThemeProvider>
  )
}

describe('CustomerTable', () => {
  it('shows customer code and name', () => {
    wrap([mkRow({ bonus1: 1000 })])
    expect(screen.getByText('KH001')).toBeInTheDocument()
    expect(screen.getByText('Khách Hàng A')).toBeInTheDocument()
  })

  it('shows aggregated bonus per customer across multiple rows', () => {
    const rows = [
      mkRow({ id: 'r1', bonus1: 1000, bonus2: 0, bonus3: 0 }),
      mkRow({ id: 'r2', bonus1: 2000, bonus2: 500, bonus3: 0, documentNumber: 'CT002' }),
    ]
    wrap(rows)
    // totalBonus = 1000+2000+0+500 = 3500, bonus1 = 3000
    expect(screen.getByText(/3\.000/)).toBeInTheDocument() // bonus1 total (vi-VN format)
  })

  it('row click calls onOpenCustomer with code', () => {
    const onOpenCustomer = vi.fn()
    wrap([mkRow({ bonus1: 500 })], onOpenCustomer)
    fireEvent.click(screen.getByRole('row', { name: /KH001/i }))
    expect(onOpenCustomer).toHaveBeenCalledWith('KH001')
  })

  it('search by code filters customers', () => {
    const rows = [
      mkRow({ customerCode: 'KH001', customerName: 'Alpha', id: 'r1' }),
      mkRow({ customerCode: 'KH002', customerName: 'Beta', id: 'r2' }),
    ]
    wrap(rows)
    fireEvent.change(screen.getByRole('textbox', { name: /tìm/i }), { target: { value: 'KH001' } })
    expect(screen.getByText('Alpha')).toBeInTheDocument()
    expect(screen.queryByText('Beta')).not.toBeInTheDocument()
  })

  it('search by name filters customers', () => {
    const rows = [
      mkRow({ customerCode: 'KH001', customerName: 'Alpha', id: 'r1' }),
      mkRow({ customerCode: 'KH002', customerName: 'Beta', id: 'r2' }),
    ]
    wrap(rows)
    fireEvent.change(screen.getByRole('textbox', { name: /tìm/i }), { target: { value: 'beta' } })
    expect(screen.getByText('Beta')).toBeInTheDocument()
    expect(screen.queryByText('Alpha')).not.toBeInTheDocument()
  })

  it('branch filter shows only matching customers', async () => {
    const rows = [
      mkRow({ customerCode: 'KH001', branch: 'HN', id: 'r1' }),
      mkRow({ customerCode: 'KH002', branch: 'HCM', id: 'r2' }),
    ]
    wrap(rows)
    // Open branch select
    const branchSelect = screen.getByRole('combobox', { name: /chi nhánh/i })
    fireEvent.mouseDown(branchSelect)
    await waitFor(() => screen.getByRole('option', { name: 'HN' }))
    fireEvent.click(screen.getByRole('option', { name: 'HN' }))
    await waitFor(() => {
      expect(screen.getByText('KH001')).toBeInTheDocument()
      expect(screen.queryByText('KH002')).not.toBeInTheDocument()
    })
  })

  it('pagination: shows 50 per page and navigation when >50 customers', () => {
    const rows: PipelineRow[] = []
    for (let i = 0; i < 55; i++) {
      rows.push(mkRow({ id: `r${i}`, customerCode: `KH${String(i).padStart(3, '0')}`, customerName: `Khách ${i}`, bonus1: i * 1000 }))
    }
    wrap(rows)
    // Page 1: 50 items; pagination nav appears
    expect(screen.getByRole('navigation')).toBeInTheDocument()
    // KH000-KH049 should be in page 1 (sorted by totalBonus desc: KH054, KH053... )
    // After sort by totalBonus desc: first 50 shown, last 5 on page 2
    const cells = screen.getAllByRole('cell')
    const codes = cells.map(c => c.textContent).filter(t => t?.match(/^KH\d{3}$/))
    expect(codes.length).toBe(50)
  })

  it('getFinalAmount column renders when provided', () => {
    const rows = [mkRow({ bonus1: 1000 })]
    wrap(rows, vi.fn(), (code) => code === 'KH001' ? 25000 : null)
    expect(screen.getByText('Tiền cuối')).toBeInTheDocument()
    expect(screen.getByText(/25\.000/)).toBeInTheDocument()
  })

  it('getFinalAmount column not rendered when not provided', () => {
    wrap([mkRow({ bonus1: 1000 })])
    expect(screen.queryByText('Tiền cuối')).not.toBeInTheDocument()
  })

  it('sort by bonus1 column heading changes sort order', async () => {
    const rows = [
      mkRow({ id: 'r1', customerCode: 'KH001', bonus1: 100, bonus2: 0, bonus3: 0 }),
      mkRow({ id: 'r2', customerCode: 'KH002', bonus1: 500, bonus2: 0, bonus3: 0 }),
    ]
    wrap(rows)
    // Default sort is totalBonus desc — KH002 should be first
    const sortLabel = screen.getByRole('button', { name: /mốc 1/i })
    fireEvent.click(sortLabel) // sort by bonus1 desc
    await waitFor(() => {
      const codes = screen.getAllByRole('cell').map(c => c.textContent).filter(t => t?.match(/^KH\d{3}$/))
      expect(codes[0]).toBe('KH002') // higher bonus1 first
    })
  })

  it('shows customer count', () => {
    const rows = [
      mkRow({ id: 'r1', customerCode: 'KH001' }),
      mkRow({ id: 'r2', customerCode: 'KH002' }),
    ]
    wrap(rows)
    expect(screen.getByText(/2 khách hàng/i)).toBeInTheDocument()
  })

  it('W5: "Tiền cuối" column is sortable when getFinalAmount provided', async () => {
    const rows = [
      mkRow({ id: 'r1', customerCode: 'KH001', bonus1: 100 }),
      mkRow({ id: 'r2', customerCode: 'KH002', bonus1: 200 }),
    ]
    const finals = new Map([['KH001', 50000], ['KH002', 10000]])
    wrap(rows, vi.fn(), (code) => finals.get(code) ?? null)
    // "Tiền cuối" header should be a sort label
    const sortLabel = screen.getByRole('button', { name: /tiền cuối/i })
    expect(sortLabel).toBeInTheDocument()
    fireEvent.click(sortLabel) // sort by finalAmount desc
    await waitFor(() => {
      const codes = screen.getAllByRole('cell').map(c => c.textContent).filter(t => t?.match(/^KH\d{3}$/))
      expect(codes[0]).toBe('KH001') // KH001 has higher final amount
    })
  })
})
