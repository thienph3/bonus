/**
 * OverviewSummary — summary cards (rows, customers, branches, date range, totals),
 * required-field empty counts (highlighted when non-zero), quality score,
 * rates table and uncovered (code, method) pairs.
 */
import Box from '@mui/material/Box'
import Card from '@mui/material/Card'
import CardContent from '@mui/material/CardContent'
import Chip from '@mui/material/Chip'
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

const SCORE_COLOR: Record<string, 'success' | 'warning' | 'error'> = {
  green: 'success', yellow: 'warning', red: 'error',
}
const SCORE_LABEL: Record<string, string> = {
  green: '✅ Dữ liệu tốt', yellow: '⚠️ Có cảnh báo', red: '❌ Có lỗi nghiêm trọng',
}

interface Props { profile: DataProfile }

export default function OverviewSummary({ profile }: Props) {
  const { rowCount, distinctCustomers, distinctBranches, dateRange, totalIncrease, totalDecrease, emptyCounts, qualityScore, ratesFound, noRateCount, rates, pairsWithoutRate, pairsWithoutRateMore, ratesWarnings } = profile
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
      {qualityScore && (
        <Box sx={{ mb: 1.5, display: 'flex', alignItems: 'center', gap: 1 }}>
          <Chip color={SCORE_COLOR[qualityScore]} label={SCORE_LABEL[qualityScore]} size="small" />
          <Typography variant="caption" color="text.secondary">Điểm chất lượng dữ liệu (tư vấn — không ảnh hưởng đến Tính toán)</Typography>
        </Box>
      )}
      {ratesFound !== undefined && ratesFound > 0 && (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.5 }}>
          Tỷ lệ % chiết khấu: {ratesFound} quy tắc
          {noRateCount !== undefined && noRateCount > 0 && ` · ${num.format(noRateCount)} dòng không có tỷ lệ`}
        </Typography>
      )}
      {ratesFound === 0 && (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.5 }}>
          Chưa có sheet bonus_rates — không tính tiền thưởng cuối.
        </Typography>
      )}
      {ratesWarnings && ratesWarnings.length > 0 && (
        <Box sx={{ mb: 1 }}>
          {ratesWarnings.slice(0, 20).map((w, i) => (
            <Typography key={i} variant="caption" color="warning.main" sx={{ display: 'block' }}>{w}</Typography>
          ))}
          {ratesWarnings.length > 20 && <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>…còn {num.format(ratesWarnings.length - 20)} cảnh báo khác</Typography>}
        </Box>
      )}
      {rates && rates.length > 0 && (
        <Paper sx={{ mb: 2, overflowX: 'auto' }}>
          <Typography variant="subtitle2" sx={{ p: 1.5, pb: 0 }}>Tỷ lệ % chiết khấu</Typography>
          <Table size="small">
            <TableHead><TableRow>
              <TableCell>Mã vụ việc</TableCell><TableCell>Hình thức bán</TableCell>
              <TableCell align="right">Tỷ lệ 1 (%)</TableCell><TableCell align="right">Tỷ lệ 2 (%)</TableCell><TableCell align="right">Tỷ lệ 3 (%)</TableCell>
            </TableRow></TableHead>
            <TableBody>
              {rates.slice(0, 10).map((r, i) => (
                <TableRow key={i}>
                  <TableCell>{r.seasonalCode}</TableCell><TableCell>{r.salesMethod}</TableCell>
                  <TableCell align="right">{r.rate1}</TableCell><TableCell align="right">{r.rate2}</TableCell><TableCell align="right">{r.rate3}</TableCell>
                </TableRow>
              ))}
              {rates.length > 10 && <TableRow><TableCell colSpan={5} sx={{ color: 'text.secondary', fontStyle: 'italic' }}>…còn {num.format(rates.length - 10)} quy tắc</TableCell></TableRow>}
            </TableBody>
          </Table>
        </Paper>
      )}
      {pairsWithoutRate && pairsWithoutRate.length > 0 && (
        <Paper sx={{ mb: 2, overflowX: 'auto' }}>
          <Typography variant="subtitle2" sx={{ p: 1.5, pb: 0 }}>Cặp (mã vụ việc, hình thức bán) không có tỷ lệ</Typography>
          <Table size="small">
            <TableHead><TableRow>
              <TableCell>Mã vụ việc</TableCell><TableCell>Hình thức bán</TableCell><TableCell align="right">Số dòng</TableCell>
            </TableRow></TableHead>
            <TableBody>
              {pairsWithoutRate.map((p, i) => (
                <TableRow key={i}><TableCell>{p.seasonalCode}</TableCell><TableCell>{p.salesMethod}</TableCell><TableCell align="right">{num.format(p.rows)}</TableCell></TableRow>
              ))}
              {pairsWithoutRateMore !== undefined && pairsWithoutRateMore > 0 && (
                <TableRow><TableCell colSpan={3} sx={{ color: 'text.secondary', fontStyle: 'italic' }}>… còn {num.format(pairsWithoutRateMore)} cặp khác</TableCell></TableRow>
              )}
            </TableBody>
          </Table>
        </Paper>
      )}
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
