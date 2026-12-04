/**
 * AppShell — manages auth state.
 * Calls me() on mount to check session. Shows LoginPage when logged out,
 * Dashboard when logged in. Any UnauthorizedError from Dashboard triggers
 * onUnauthorized → back to LoginPage.
 */
import { useState, useEffect } from 'react'
import Box from '@mui/material/Box'
import CircularProgress from '@mui/material/CircularProgress'
import { me } from '../api/client'
import LoginPage from './LoginPage'
import Dashboard from './Dashboard'

type Auth = 'loading' | 'in' | 'out'

export default function AppShell() {
  const [auth, setAuth] = useState<Auth>('loading')

  useEffect(() => {
    me()
      .then(() => setAuth('in'))
      .catch(() => setAuth('out'))
  }, [])

  if (auth === 'loading') {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '100vh' }}>
        <CircularProgress />
      </Box>
    )
  }

  if (auth === 'out') {
    return <LoginPage onLogin={() => setAuth('in')} />
  }

  return <Dashboard onUnauthorized={() => setAuth('out')} />
}
