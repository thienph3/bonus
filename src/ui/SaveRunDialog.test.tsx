/**
 * SaveRunDialog tests: save success, save error, inline validation errors,
 * default period from prop.
 */
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { vi, describe, it, expect } from 'vitest'
import { ThemeProvider } from '@mui/material/styles'
import { theme } from '../theme'
import SaveRunDialog from './SaveRunDialog'

function wrap(ui: React.ReactElement) {
  return render(<ThemeProvider theme={theme}>{ui}</ThemeProvider>)
}

function submitForm() {
  const form = document.querySelector('form')
  if (form) fireEvent.submit(form)
}

describe('SaveRunDialog', () => {
  it('save-success: successful save closes the dialog', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined)
    const onClose = vi.fn()
    wrap(<SaveRunDialog open onClose={onClose} onSave={onSave} />)

    expect(screen.getByRole('dialog')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText(/tên kỳ/i), { target: { value: 'Kỳ test' } })

    submitForm()
    await waitFor(() => expect(onSave).toHaveBeenCalledWith('Kỳ test', expect.stringMatching(/^\d{4}-\d{2}$/)))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
  })

  it('save-error: failed save shows error and keeps dialog open', async () => {
    const onSave = vi.fn().mockRejectedValue(new Error('Dữ liệu vượt giới hạn lưu trữ'))
    const onClose = vi.fn()
    wrap(<SaveRunDialog open onClose={onClose} onSave={onSave} />)

    fireEvent.change(screen.getByLabelText(/tên kỳ/i), { target: { value: 'Kỳ test' } })
    submitForm()

    await waitFor(() => {
      const alerts = screen.queryAllByRole('alert')
      expect(alerts.some(a => /vượt giới hạn/i.test(a.textContent ?? ''))).toBe(true)
    })
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('inline error when name is empty', async () => {
    wrap(<SaveRunDialog open onClose={vi.fn()} onSave={vi.fn()} />)
    submitForm()
    await waitFor(() => expect(screen.getByText(/vui lòng nhập tên kỳ/i)).toBeInTheDocument())
  })

  it('inline error when period format is invalid', async () => {
    wrap(<SaveRunDialog open onClose={vi.fn()} onSave={vi.fn()} />)
    fireEvent.change(screen.getByLabelText(/tên kỳ/i), { target: { value: 'x' } })
    fireEvent.change(screen.getByLabelText(/kỳ \(yyyy-mm\)/i), { target: { value: 'invalid' } })
    submitForm()
    await waitFor(() => expect(screen.getByText(/định dạng: yyyy-mm/i)).toBeInTheDocument())
  })

  it('does not submit when name is empty (onSave not called)', async () => {
    const onSave = vi.fn()
    wrap(<SaveRunDialog open onClose={vi.fn()} onSave={onSave} />)
    submitForm()
    await waitFor(() => expect(screen.getByText(/vui lòng nhập tên kỳ/i)).toBeInTheDocument())
    expect(onSave).not.toHaveBeenCalled()
  })

  it('default period from prop shown in period field', async () => {
    wrap(<SaveRunDialog open onClose={vi.fn()} onSave={vi.fn()} defaultPeriod="2024-03" />)
    const periodField = screen.getByLabelText(/kỳ \(yyyy-mm\)/i) as HTMLInputElement
    await waitFor(() => expect(periodField.value).toBe('2024-03'))
  })

  it('default period updates when prop changes (dialog re-opens)', async () => {
    const { rerender } = wrap(<SaveRunDialog open={false} onClose={vi.fn()} onSave={vi.fn()} defaultPeriod="2024-01" />)
    rerender(<ThemeProvider theme={theme}>
      <SaveRunDialog open onClose={vi.fn()} onSave={vi.fn()} defaultPeriod="2024-05" />
    </ThemeProvider>)
    const periodField = await screen.findByLabelText(/kỳ \(yyyy-mm\)/i) as HTMLInputElement
    await waitFor(() => expect(periodField.value).toBe('2024-05'))
  })
})
