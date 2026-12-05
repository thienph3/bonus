/**
 * PreviewView — preview state content.
 * Shows summary cards, warnings, top records, and action buttons.
 * Includes "Xem chi tiết khách hàng" debug panel.
 */
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import Paper from '@mui/material/Paper'
import Table from '@mui/material/Table'
import TableBody from '@mui/material/TableBody'
import TableCell from '@mui/material/TableCell'
import TableHead from '@mui/material/TableHead'
import TableRow from '@mui/material/TableRow'
import SummaryCards from './SummaryCards'
import WarningsPanel from './WarningsPanel'
import DebugPanel from './debug/DebugPanel'
import type { PreviewData } from './types'

const vnd = new Intl.NumberFormat('vi-VN')

interface Props {
  data: PreviewData
  onExport: () => void
  onSaveRun: () => void
  onNewFile: () => void
}

export default function PreviewView({ data, onExport, onSaveRun, onNewFile }: Props) {
  const { result } = data
  const { totals, summary } = result
  const topRows = summary.filter(r => r.totalBonus > 0).slice(0, 10)
  return (
    <Box sx={{ p: 2 }}>
      <Typography variant="h6" align="center" gutterBottom>Kết quả tính toán</Typography>
      <SummaryCards result={result} />
      <WarningsPanel warnings={result.warnings} />

      <Typography variant="body2" sx={{ mt: 1.5, color: 'text.secondary' }}>
        Tổng thanh toán: {vnd.format(totals.pushed)} · Đã đối trừ thưởng: {vnd.format(totals.consumed)} · Còn lại: {vnd.format(totals.remaining)}
      </Typography>

      {topRows.length > 0 && (
        <Paper sx={{ mt: 2, overflowX: 'auto' }}>
          <Typography variant="subtitle2" sx={{ p: 1.5, pb: 0 }}>
            {topRows.length} khách hàng có thưởng cao nhất
          </Typography>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Khách hàng</TableCell>
                <TableCell align="right">Đủ ĐK mốc 1</TableCell>
                <TableCell align="right">Đủ ĐK mốc 2</TableCell>
                <TableCell align="right">Đủ ĐK mốc 3</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {topRows.map(r => (
                <TableRow key={r.customerCode}>
                  <TableCell>{r.customerCode}{r.customerName ? ` — ${r.customerName}` : ''}</TableCell>
                  <TableCell align="right">{vnd.format(r.bonus1)}</TableCell>
                  <TableCell align="right">{vnd.format(r.bonus2)}</TableCell>
                  <TableCell align="right">{vnd.format(r.bonus3)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Paper>
      )}

      <Box sx={{ display: 'flex', gap: 1.5, mt: 2.5, flexWrap: 'wrap' }}>
        <Button variant="outlined" onClick={onNewFile}>Chọn file khác</Button>
        {!data.runId && <Button variant="outlined" onClick={onSaveRun}>Lưu kỳ</Button>}
        <Button variant="contained" onClick={onExport}>Xuất Excel (Ctrl+E)</Button>
        <DebugPanel rows={result.rows} />
      </Box>
    </Box>
  )
}
