/**
 * Regression (.kiro/issues/2026-12-05-login-error-message): the login page must map the real `ApiError` thrown by
 * src/api/client.ts `login()` to the right Vietnamese message. The old test rejected with a plain `Error('Login failed: 401')`,
 * a shape the client no longer produces, so a wrong password showed a generic error in the browser.
 */
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { vi, describe, it, expect } from 'vitest'
import { ThemeProvider } from '@mui/material/styles'
import { theme } from '../theme'
import LoginPage from './LoginPage'
import { ApiError } from '../api/client'
import * as client from '../api/client'

vi.mock('../api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client')>()
  return { ...actual, login: vi.fn() }
})

async function submitWith(err: unknown) {
  vi.mocked(client.login).mockRejectedValue(err)
  render(<ThemeProvider theme={theme}><LoginPage onLogin={vi.fn()} /></ThemeProvider>)
  fireEvent.change(screen.getByLabelText(/tên đăng nhập/i), { target: { value: 'u' } })
  fireEvent.change(screen.getByLabelText(/mật khẩu/i), { target: { value: 'p' } })
  fireEvent.click(screen.getByRole('button', { name: /đăng nhập/i }))
}

describe('LoginPage error messages from ApiError', () => {
  it('401 → wrong user or password', async () => {
    await submitWith(new ApiError(401, 'unauthorized'))
    await waitFor(() => expect(screen.getByText('Sai tên đăng nhập hoặc mật khẩu')).toBeInTheDocument())
  })
  it('429 → try again later', async () => {
    await submitWith(new ApiError(429, 'rate_limited'))
    await waitFor(() => expect(screen.getByText('Thử lại sau ít phút')).toBeInTheDocument())
  })
  it('503 → server not configured', async () => {
    await submitWith(new ApiError(503, 'unavailable'))
    await waitFor(() => expect(screen.getByText('Máy chủ chưa được cấu hình')).toBeInTheDocument())
  })
  it('network failure → generic message', async () => {
    await submitWith(new TypeError('Failed to fetch'))
    await waitFor(() => expect(screen.getByText('Đã xảy ra lỗi, vui lòng thử lại')).toBeInTheDocument())
  })
})
