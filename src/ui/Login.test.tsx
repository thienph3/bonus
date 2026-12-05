/**
 * Login component tests: T-200 (login success), T-201 (login failure).
 * Mocks src/api/client and Worker.
 */
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { vi, describe, it, expect, beforeEach } from 'vitest'
import { ThemeProvider } from '@mui/material/styles'
import { theme } from '../theme'
import AppShell from './AppShell'

// Mock write-excel-file/browser to avoid browser-only APIs in jsdom
vi.mock('write-excel-file/browser', async () => import('write-excel-file/node'))

vi.mock('../api/client', async (importOriginal) => ({
  ApiError: (await importOriginal<typeof import('../api/client')>()).ApiError,
  me: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
  listRuns: vi.fn(),
  uploadRun: vi.fn(),
  openRun: vi.fn(),
  deleteRun: vi.fn(),
  deleteAll: vi.fn(),
  UnauthorizedError: class UnauthorizedError extends Error {
    constructor() { super('Unauthorized'); this.name = 'UnauthorizedError' }
  },
}))

vi.stubGlobal('Worker', vi.fn(() => ({ onmessage: null, postMessage: vi.fn(), terminate: vi.fn() })))

import * as client from '../api/client'

function wrap(ui: React.ReactElement) {
  return render(<ThemeProvider theme={theme}>{ui}</ThemeProvider>)
}

/** Submit the login form via the form element (fireEvent.click does not trigger submit in jsdom). */
function submitLoginForm() {
  const form = document.querySelector('form')
  if (form) fireEvent.submit(form)
}

describe('Login page', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(client.listRuns).mockResolvedValue([])
  })

  // T-200: successful login transitions to initial dashboard state
  it('T-200: login success shows file-open button, no error', async () => {
    vi.mocked(client.me).mockRejectedValue(new Error('401'))
    vi.mocked(client.login).mockResolvedValue(undefined)
    wrap(<AppShell />)

    await waitFor(() => expect(screen.getByRole('button', { name: /đăng nhập/i })).toBeInTheDocument())

    fireEvent.change(screen.getByLabelText(/tên đăng nhập/i), { target: { value: 'admin' } })
    fireEvent.change(screen.getByLabelText(/mật khẩu/i), { target: { value: 'secret' } })
    submitLoginForm()

    // After successful login, Dashboard renders with file-open button
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /chọn file excel/i })).toBeInTheDocument(),
      { timeout: 3000 }
    )
    expect(screen.queryByRole('button', { name: /đăng nhập/i })).not.toBeInTheDocument()
    // No login-error alert (StorageBanner alerts are present but that's correct)
    expect(screen.queryByText(/sai tên đăng nhập/i)).not.toBeInTheDocument()
  })

  // T-201: 401 login failure → generic error, password cleared
  it('T-201: login failure 401 → generic error, password cleared', async () => {
    vi.mocked(client.me).mockRejectedValue(new Error('401'))
    vi.mocked(client.login).mockRejectedValue(new client.ApiError(401, 'unauthorized'))
    wrap(<AppShell />)

    await waitFor(() => expect(screen.getByRole('button', { name: /đăng nhập/i })).toBeInTheDocument())

    const passwordInput = screen.getByLabelText(/mật khẩu/i)
    fireEvent.change(passwordInput, { target: { value: 'wrongpassword' } })
    submitLoginForm()

    await waitFor(() => {
      const alerts = screen.queryAllByRole('alert')
      return alerts.some(a => /sai tên đăng nhập/i.test(a.textContent ?? ''))
    }, { timeout: 3000 })

    const alert = screen.getAllByRole('alert').find(a => /sai tên đăng nhập/i.test(a.textContent ?? ''))
    expect(alert).toBeDefined()
    expect(passwordInput).toHaveValue('')
  })
})
