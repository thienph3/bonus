/**
 * RunListPage — "Các kỳ đã lưu" view.
 * Table with sort (period / date), search by name, actions Mở / Xuất / Xóa.
 * "Xóa toàn bộ" with confirm dialog moves here from the old RunSelector bar.
 */
import { useState, useMemo } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogTitle from '@mui/material/DialogTitle'
import DialogContent from '@mui/material/DialogContent'
import DialogActions from '@mui/material/DialogActions'
import IconButton from '@mui/material/IconButton'
import TextField from '@mui/material/TextField'
import Table from '@mui/material/Table'
import TableBody from '@mui/material/TableBody'
import TableCell from '@mui/material/TableCell'
import TableHead from '@mui/material/TableHead'
import TableRow from '@mui/material/TableRow'
import Typography from '@mui/material/Typography'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import type { RunInfo } from '../../api/types'

type SortKey = 'period' | 'date'
const vnd = new Intl.NumberFormat('vi-VN')

function sorted(runs: RunInfo[], key: SortKey): RunInfo[] {
  return [...runs].sort((a, b) => key === 'period' ? b.period.localeCompare(a.period) : b.createdAt - a.createdAt)
}

interface Props {
  runs: RunInfo[]
  onOpen: (id: string) => void
  onExport: (id: string) => void
  onDelete: (id: string) => void
  onDeleteAll: () => void
  onClose: () => void
}

export default function RunListPage({ runs, onOpen, onExport, onDelete, onDeleteAll, onClose }: Props) {
  const [search, setSearch] = useState('')
  const [sortKey, setSortKey] = useState<SortKey>('date')
  const [confirmId, setConfirmId] = useState<string | null>(null)
  const [confirmAll, setConfirmAll] = useState(false)

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    const base = sorted(runs, sortKey)
    return q ? base.filter(r => r.name.toLowerCase().includes(q)) : base
  }, [runs, search, sortKey])

  return (
    <Box sx={{ p: 2 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
        <IconButton onClick={onClose} size="small" aria-label="Quay lại"><ArrowBackIcon /></IconButton>
        <Typography variant="h6" sx={{ flex: 1 }}>Các kỳ đã lưu</Typography>
        <Button size="small" color="error" onClick={() => setConfirmAll(true)} disabled={runs.length === 0}>Xóa toàn bộ</Button>
      </Box>
      <Box sx={{ display: 'flex', gap: 1, mb: 2, flexWrap: 'wrap' }}>
        <TextField label="Tìm theo tên" size="small" value={search} onChange={e => setSearch(e.target.value)} sx={{ flex: 1, minWidth: 200 }} />
        <Button size="small" variant={sortKey === 'date' ? 'contained' : 'outlined'} onClick={() => setSortKey('date')}>Theo ngày</Button>
        <Button size="small" variant={sortKey === 'period' ? 'contained' : 'outlined'} onClick={() => setSortKey('period')}>Theo kỳ</Button>
      </Box>
      {filtered.length === 0 ? (
        <Typography color="text.secondary" align="center" sx={{ mt: 4 }}>Chưa có kỳ nào được lưu.</Typography>
      ) : (
        <Box sx={{ overflowX: 'auto' }}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Tên</TableCell><TableCell>Kỳ</TableCell><TableCell>Ngày lưu</TableCell>
                <TableCell align="right">Dòng</TableCell><TableCell align="right">KH</TableCell>
                <TableCell align="right">Tổng đủ ĐK</TableCell>
                <TableCell align="right">Mốc 1</TableCell><TableCell align="right">Mốc 2</TableCell><TableCell align="right">Mốc 3</TableCell>
                <TableCell>Hành động</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filtered.map(r => (
                <TableRow key={r.id}>
                  <TableCell>{r.name}</TableCell>
                  <TableCell>{r.period}</TableCell>
                  <TableCell>{new Date(r.createdAt).toLocaleDateString('vi-VN')}</TableCell>
                  <TableCell align="right">{r.summary.rows}</TableCell>
                  <TableCell align="right">{r.summary.customers}</TableCell>
                  <TableCell align="right">{vnd.format(r.summary.totalBonus)}</TableCell>
                  <TableCell align="right">{vnd.format(r.summary.bonus1)}</TableCell>
                  <TableCell align="right">{vnd.format(r.summary.bonus2)}</TableCell>
                  <TableCell align="right">{vnd.format(r.summary.bonus3)}</TableCell>
                  <TableCell>
                    <Box sx={{ display: 'flex', gap: 0.5 }}>
                      <Button size="small" onClick={() => onOpen(r.id)}>Mở</Button>
                      <Button size="small" onClick={() => onExport(r.id)}>Xuất</Button>
                      <Button size="small" color="error" onClick={() => setConfirmId(r.id)}>Xóa</Button>
                    </Box>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Box>
      )}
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
