/**
 * SaveRunDialog — dialog to name and assign a period (YYYY-MM) to a run
 * before uploading it to the Worker API.
 * On save error: shows the error message and stays open.
 */
import { useState, type FormEvent } from 'react'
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
}

function defaultPeriod(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export default function SaveRunDialog({ open, onClose, onSave }: Props) {
  const [name, setName] = useState('')
  const [period, setPeriod] = useState(defaultPeriod)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) return
    setLoading(true)
    setError('')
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
      <Box component="form" onSubmit={handleSubmit}>
        <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: 1, minWidth: 300 }}>
          {error && <Alert severity="error" role="alert">{error}</Alert>}
          <TextField label="Tên kỳ" value={name} onChange={e => setName(e.target.value)} required autoFocus />
          <TextField label="Kỳ (YYYY-MM)" value={period} onChange={e => setPeriod(e.target.value)}
            required placeholder="2024-01" />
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
