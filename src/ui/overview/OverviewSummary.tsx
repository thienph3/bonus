/**
 * OverviewSummary — summary cards (rows, customers, branches, date range, totals)
 * and required-field empty counts (highlighted when non-zero).
 */
import Box from '@mui/material/Box'
import Card from '@mui/material/Card'
import CardContent from '@mui/material/CardContent'
import Typography from '@mui/material/Typography'
import Table from '@mui/material/Table'
import TableBody from '@mui/material/TableBody'
import TableCell from '@mui/material/TableCell'
import TableHead from '@mui/material/TableHead'
import TableRow from '@mui/material/TableRow'
import Paper from '@mui/material/Paper'
import type { DataProfile, RequiredFieldKey } from '../../core/profile'
import { formatDate } from '../../core/dates'

const vnd = new Intl.NumberFormat('vi-VN')
const num = new Intl.NumberFormat('vi-VN')

const REQUIRED_LABELS: Record<RequiredFieldKey, string> = {
  documentNumber: 'Số chứng từ', documentDate: 'Ngày chứng từ', paymentPeriod: 'Kỳ hạn thanh toán',
  seasonalCode: 'Mã vụ việc', salesMethod: 'Hình thức bán', customerCode: 'Mã khách hàng', branch: 'Chi nhánh',
}

interface Props { profile: DataProfile }

export default function OverviewSummary({ profile }: Props) {
  const { rowCount, distinctCustomers, distinctBranches, dateRange, totalIncrease, totalDecrease, emptyCounts } = profile
  const cards = [
    { label: 'Số dòng', value: num.format(rowCount) },
    { label: 'Khách hàng', value: num.format(distinctCustomers) },
    { label: 'Chi nhánh', value: num.format(distinctBranches) },
    { label: 'Từ ngày', value: dateRange.min != null ? formatDate(dateRange.min) : '—' },
    { label: 'Đến ngày', value: dateRange.max != null ? formatDate(dateRange.max) : '—' },
    { label: 'Tổng tăng', value: vnd.format(totalIncrease) },
    { label: 'Tổng giảm', value: vnd.format(totalDecrease) },
  ]

  const emptyRows = (Object.entries(emptyCounts) as [RequiredFieldKey, number][])
    .filter(([, c]) => c > 0)
    .map(([k, c]) => ({ key: k, label: REQUIRED_LABELS[k], count: c }))

  return (
    <Box>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, mb: 2 }}>
        {cards.map(c => (
          <Card key={c.label} sx={{ minWidth: 110 }}>
            <CardContent sx={{ pb: '8px !important', pt: 1.5 }}>
              <Typography variant="caption" color="text.secondary">{c.label}</Typography>
              <Typography variant="body2" sx={{ fontWeight: 'bold' }}>{c.value}</Typography>
            </CardContent>
          </Card>
        ))}
      </Box>

      <Paper sx={{ mb: 2, overflowX: 'auto' }}>
        <Typography variant="subtitle2" sx={{ p: 1.5, pb: 0 }}>Trường bắt buộc — ô trống</Typography>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Trường</TableCell>
              <TableCell align="right">Số ô trống</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {emptyRows.map(r => (
              <TableRow key={r.key} sx={r.count > 0 ? { bgcolor: 'warning.light' } : undefined}>
                <TableCell>{r.label}</TableCell>
                <TableCell align="right" sx={r.count > 0 ? { fontWeight: 'bold', color: 'warning.dark' } : undefined}>
                  {num.format(r.count)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Paper>
    </Box>
  )
}
