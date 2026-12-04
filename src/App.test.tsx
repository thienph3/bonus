import { render, screen, waitFor } from '@testing-library/react'
import { vi } from 'vitest'
import { ThemeProvider } from '@mui/material/styles'
import { theme } from './theme'
import App from './App'

vi.mock('write-excel-file/browser', async () => import('write-excel-file/node'))
vi.mock('./api/client', () => ({
  me: vi.fn().mockRejectedValue(new Error('401')),
  login: vi.fn(),
  logout: vi.fn(),
  listRuns: vi.fn().mockResolvedValue([]),
  uploadRun: vi.fn(),
  openRun: vi.fn(),
  deleteRun: vi.fn(),
  deleteAll: vi.fn(),
  UnauthorizedError: class extends Error { constructor() { super('Unauthorized') } },
}))
vi.stubGlobal('Worker', vi.fn(() => ({ onmessage: null, postMessage: vi.fn(), terminate: vi.fn() })))

test('app renders login page when not authenticated', async () => {
  render(
    <ThemeProvider theme={theme}>
      <App />
    </ThemeProvider>,
  )
  await waitFor(() => expect(screen.getByRole('button', { name: /đăng nhập/i })).toBeInTheDocument())
})
