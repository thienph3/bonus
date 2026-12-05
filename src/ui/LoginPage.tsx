/**
 * LoginPage — single-user login form.
 * 401 → generic "wrong credentials" (never reveals which field is wrong).
 * 429 → "try again in a few minutes".
 * 503 → "server not configured".
 * Password is cleared from state after every submit attempt.
 */
import { useState, type FormEvent } from 'react'
import Box from '@mui/material/Box'
import TextField from '@mui/material/TextField'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import Alert from '@mui/material/Alert'
import CircularProgress from '@mui/material/CircularProgress'
import { ApiError, login } from '../api/client'

interface Props { onLogin: () => void }

/** HTTP status of a failed login (`ApiError` from src/api/client.ts); 0 for network or unknown errors. */
function statusFrom(err: unknown): number {
  return err instanceof ApiError ? err.status : 0
}

function errText(status: number): string {
  if (status === 401) return 'Sai tên đăng nhập hoặc mật khẩu'
  if (status === 429) return 'Thử lại sau ít phút'
  if (status === 503) return 'Máy chủ chưa được cấu hình'
  return 'Đã xảy ra lỗi, vui lòng thử lại'
}

export default function LoginPage({ onLogin }: Props) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      await login(username, password)
      setPassword('')
      onLogin()
    } catch (err) {
      setPassword('')
      setError(errText(statusFrom(err)))
    } finally {
      setLoading(false)
    }
  }

  return (
    <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '100vh' }}>
      <Box component="form" onSubmit={handleSubmit}
        sx={{ width: 320, p: 3, display: 'flex', flexDirection: 'column', gap: 2, bgcolor: 'background.paper', borderRadius: 2, boxShadow: 2 }}>
        <Typography variant="h5" align="center">CKTT — Đăng nhập</Typography>
        {error && <Alert severity="error" role="alert">{error}</Alert>}
        <TextField label="Tên đăng nhập" value={username} onChange={e => setUsername(e.target.value)}
          autoComplete="username" required disabled={loading} />
        <TextField label="Mật khẩu" type="password" value={password} onChange={e => setPassword(e.target.value)}
          slotProps={{ htmlInput: { autoComplete: 'current-password' } }} required disabled={loading} />
        <Button type="submit" variant="contained" disabled={loading}>
          {loading ? <CircularProgress size={20} /> : 'Đăng nhập'}
        </Button>
      </Box>
    </Box>
  )
}
