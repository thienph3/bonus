/**
 * MergeDialog tests: shows warning, lists spellings with counts, default canonical = most frequent,
 * cancel = no merge, confirm = emits Merge with correct from/to, merge-only for eligible fields.
 */
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { vi, describe, it, expect } from 'vitest'
import { ThemeProvider } from '@mui/material/styles'
import { theme } from '../../theme'
import MergeDialog from './MergeDialog'
import type { LookAlikeGroup } from '../../core/profile'
import type { Merge } from '../../core/types'

vi.mock('write-excel-file/browser', async () => import('write-excel-file/node'))

const group: LookAlikeGroup = {
  normalized: 'vv001',
  spellings: [
    { value: 'VV001', count: 80 },  // most frequent → default canonical
    { value: 'vv001', count: 5 },
    { value: 'VV 001', count: 2 },
  ],
  spellingsMore: 0,
}

function wrap(onConfirm = vi.fn(), field: Parameters<typeof MergeDialog>[0]['field'] = 'seasonalCode') {
  return render(
    <ThemeProvider theme={theme}>
      <MergeDialog field={field} group={group} open={true} onClose={vi.fn()} onConfirm={onConfirm} />
    </ThemeProvider>
  )
}

describe('MergeDialog', () => {
  it('shows warning text about result change', () => {
    wrap()
    expect(screen.getByText(/Kết quả sẽ khác với khi không gộp/)).toBeInTheDocument()
    expect(screen.getByText(/thay đổi được ghi lại trong kỳ/)).toBeInTheDocument()
  })

  it('lists all spellings with row counts', () => {
    wrap()
    expect(screen.getByText(/VV001.*80|80.*VV001/)).toBeInTheDocument()
    expect(screen.getByText(/vv001.*5|5.*vv001/)).toBeInTheDocument()
    expect(screen.getByText(/VV 001.*2|2.*VV 001/)).toBeInTheDocument()
  })

  it('default selection is most frequent value (VV001 with 80 rows)', () => {
    wrap()
    // VV001 radio should be checked by default
    const radios = screen.getAllByRole('radio')
    // Find the VV001 radio
    const vv001Radio = radios.find(r => r.getAttribute('value') === 'VV001')
    expect(vv001Radio).toBeTruthy()
    expect(vv001Radio).toBeChecked()
  })

  it('cancel button does not call onConfirm', async () => {
    const onConfirm = vi.fn()
    wrap(onConfirm)
    fireEvent.click(screen.getByRole('button', { name: /hủy/i }))
    await waitFor(() => expect(onConfirm).not.toHaveBeenCalled())
  })

  it('confirm calls onConfirm with correct merge (from = non-canonical, to = canonical)', async () => {
    const onConfirm = vi.fn()
    wrap(onConfirm)
    fireEvent.click(screen.getByRole('button', { name: /xác nhận gộp/i }))
    await waitFor(() => {
      expect(onConfirm).toHaveBeenCalledOnce()
      const merge: Merge = onConfirm.mock.calls[0][0]
      expect(merge.field).toBe('seasonalCode')
      expect(merge.to).toBe('VV001')
      expect(merge.from).toContain('vv001')
      expect(merge.from).toContain('VV 001')
      expect(merge.from).not.toContain('VV001')
    })
  })

  it('changing selection changes the canonical', async () => {
    const onConfirm = vi.fn()
    wrap(onConfirm)
    // Select vv001 as canonical instead
    const radios = screen.getAllByRole('radio')
    const vv001Radio = radios.find(r => r.getAttribute('value') === 'vv001')!
    fireEvent.click(vv001Radio)
    fireEvent.click(screen.getByRole('button', { name: /xác nhận gộp/i }))
    await waitFor(() => {
      const merge: Merge = onConfirm.mock.calls[0][0]
      expect(merge.to).toBe('vv001')
      expect(merge.from).toContain('VV001')
    })
  })
})
