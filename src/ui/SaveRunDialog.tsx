/**
 * SaveRunDialog — dialog to name and assign a period (YYYY-MM) to a run.
 * Inline helperText errors for empty name and invalid period format.
 * defaultPeriod prop: latest document month from the data (via deriveExportPeriod).
 * Falls back to current calendar month when prop is absent.
 */
import { useState, useEffect, type FormEvent } from 'react'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogTitle from '@mui/material/DialogTitle'
import DialogContent from '@mui/material/DialogContent'
import DialogActions from '@mui/material/DialogActions'
import TextField from '@mui/material/TextField'
import Box from '@mui/material/Box'
import Alert from '@mui/material/Alert'
import CircularProgress from '@mui/material/CircularProgress'

interface Props {
  open: boolean
  onClose: () => void
  onSave: (name: string, period: string) => Promise<void>
  defaultPeriod?: string
}

function currentMonth(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

const PERIOD_RE = /^\d{4}-(0[1-9]|1[0-2])$/

export default function SaveRunDialog({ open, onClose, onSave, defaultPeriod }: Props) {
  const [name, setName] = useState('')
  const [period, setPeriod] = useState(() => defaultPeriod || currentMonth())
  const [nameError, setNameError] = useState('')
  const [periodError, setPeriodError] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  // Reset form each time the dialog opens (picks up updated defaultPeriod).
  useEffect(() => {
    if (!open) return
    setName(''); setPeriod(defaultPeriod || currentMonth())
    setNameError(''); setPeriodError(''); setError('')
  }, [open, defaultPeriod])

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const nErr = !name.trim() ? 'Vui lòng nhập tên kỳ' : ''
    const pErr = !PERIOD_RE.test(period) ? 'Định dạng: YYYY-MM (ví dụ: 2024-01)' : ''
    setNameError(nErr); setPeriodError(pErr)
    if (nErr || pErr) return
    setLoading(true); setError('')
    try {
      await onSave(name.trim(), period)
      setName('')
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thực hiện được, thử lại')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={open} onClose={onClose}>
      <DialogTitle>Lưu kỳ tính toán</DialogTitle>
      <Box component="form" onSubmit={handleSubmit} noValidate>
        <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: 1, minWidth: 300 }}>
          {error && <Alert severity="error" role="alert">{error}</Alert>}
          <TextField label="Tên kỳ" value={name} onChange={e => setName(e.target.value)}
            error={!!nameError} helperText={nameError} required autoFocus />
          <TextField label="Kỳ (YYYY-MM)" value={period} onChange={e => setPeriod(e.target.value)}
            error={!!periodError} helperText={periodError} required placeholder="2024-01" />
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} disabled={loading}>Hủy</Button>
          <Button type="submit" variant="contained" disabled={loading}>
            {loading ? <CircularProgress size={18} /> : 'Lưu'}
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  )
}
