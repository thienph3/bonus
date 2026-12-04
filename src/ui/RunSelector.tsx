/**
 * RunSelector — bar listing saved runs at the top of the dashboard.
 * Each run has an explicit "Mở" button (fixes the Select-defaulting bug) and
 * a "Xóa" button behind a confirm dialog. "Xóa toàn bộ" clears everything.
 */
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogTitle from '@mui/material/DialogTitle'
import DialogContent from '@mui/material/DialogContent'
import DialogActions from '@mui/material/DialogActions'
import Typography from '@mui/material/Typography'
import { useState } from 'react'
import type { RunInfo } from '../api/types'

interface Props {
  runs: RunInfo[]
  onOpen: (id: string) => void
  onDelete: (id: string) => void
  onDeleteAll: () => void
}

export default function RunSelector({ runs, onOpen, onDelete, onDeleteAll }: Props) {
  const [confirmId, setConfirmId] = useState<string | null>(null)
  const [confirmAll, setConfirmAll] = useState(false)

  if (runs.length === 0) return null

  return (
    <Box sx={{ px: 2, py: 1, bgcolor: 'background.paper', borderBottom: 1, borderColor: 'divider' }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
        <Typography variant="caption" sx={{ whiteSpace: 'nowrap' }}>Kỳ đã lưu:</Typography>
        {runs.map(r => (
          <Box key={r.id} sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
            <Typography variant="caption" sx={{ maxWidth: 280, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {r.name} ({r.period}) — {new Date(r.createdAt).toLocaleDateString('vi-VN')}
            </Typography>
            <Button size="small" onClick={() => onOpen(r.id)}>Mở</Button>
            <Button size="small" color="error" onClick={() => setConfirmId(r.id)}>Xóa</Button>
          </Box>
        ))}
        <Button size="small" color="error" onClick={() => setConfirmAll(true)}>Xóa toàn bộ</Button>
      </Box>

      <Dialog open={confirmId !== null} onClose={() => setConfirmId(null)} transitionDuration={0}>
        <DialogTitle>Xóa kỳ này?</DialogTitle>
        <DialogContent>Toàn bộ data của kỳ này sẽ bị xóa vĩnh viễn.</DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmId(null)}>Hủy</Button>
          <Button color="error" onClick={() => { onDelete(confirmId!); setConfirmId(null) }}>Xóa</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={confirmAll} onClose={() => setConfirmAll(false)} transitionDuration={0}>
        <DialogTitle>Xóa toàn bộ?</DialogTitle>
        <DialogContent>Tất cả các kỳ đã lưu sẽ bị xóa vĩnh viễn.</DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmAll(false)}>Hủy</Button>
          <Button color="error" onClick={() => { onDeleteAll(); setConfirmAll(false) }}>Xóa tất cả</Button>
        </DialogActions>
      </Dialog>
    </Box>
  )
}
