/**
 * SaveRunDialog tests: save success (closes dialog) and save error (shows error, stays open).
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
      return alerts.some(a => /vượt giới hạn/i.test(a.textContent ?? ''))
    })
    // Dialog stays open
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
  })
})
