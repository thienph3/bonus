/**
 * TraceGroupView — sort table (paginated, 100/page), legend and paginated FIFO step list for one trace group.
 */
import { useState, useMemo } from 'react'
import Box from '@mui/material/Box'
import Paper from '@mui/material/Paper'
import Pagination from '@mui/material/Pagination'
import Table from '@mui/material/Table'
import TableBody from '@mui/material/TableBody'
import TableCell from '@mui/material/TableCell'
import TableHead from '@mui/material/TableHead'
import TableRow from '@mui/material/TableRow'
import Typography from '@mui/material/Typography'
import type { TraceGroup } from '../../core/trace'
import type { BonusRate } from '../../core/types'
import { mkRateKey } from '../../core/rates'
import { formatDate } from '../../core/dates'
import StepList from './StepList'

const PAGE = 100
const vnd = new Intl.NumberFormat('vi-VN')

function fmt(d: number | null): string { return d != null ? formatDate(d) : '—' }

const LEGEND = `Thứ tự sắp xếp:
1. Mã khách hàng (tăng dần)
2. Chi nhánh (tăng dần)
3. Mã vụ việc (tăng dần)
4. Loại: Giảm (0) trước Tăng (1)
5. Hạn thanh toán (tăng dần)
6. Giảm thưởng (giảm dần)
7. Giảm không thưởng (giảm dần)
8. Tăng thưởng (giảm dần)
9. Tăng không thưởng (giảm dần)`

interface Props { group: TraceGroup; rates?: BonusRate[] }

export default function TraceGroupView({ group, rates }: Props) {
  const [sortPage, setSortPage] = useState(1)
  const { branch, seasonalCode, steps } = group
  const rateByKey = useMemo(() => rates ? new Map(rates.map(r => [mkRateKey(r), r])) : new Map(), [rates])
  const hasRates = rates && rates.length > 0
  function fmtRatePct(rateKey: string | null | undefined): string {
    if (!rateKey) return '—'
    const r = rateByKey.get(rateKey)
    return r ? `${r.rate1}% / ${r.rate2}% / ${r.rate3}%` : rateKey
  }
  const sortPageCount = Math.max(1, Math.ceil(steps.length / PAGE))
  const page = Math.min(sortPage, sortPageCount) // clamp when the group shrinks (another customer)
  const sortSlice = steps.slice((page - 1) * PAGE, page * PAGE)

  return (
    <Box sx={{ mb: 3 }}>
      <Typography variant="subtitle1" sx={{ mb: 1 }}>
        Chi nhánh: <strong>{branch}</strong> · Mã vụ: <strong>{seasonalCode}</strong>
      </Typography>

      <Paper sx={{ mb: 1, overflowX: 'auto' }}>
        <Typography variant="caption" sx={{ p: 1, display: 'block', fontWeight: 'bold' }}>
          Thứ tự sắp xếp FIFO
        </Typography>
        {sortPageCount > 1 && (
          <Box sx={{ px: 1 }}>
            <Pagination count={sortPageCount} page={page} onChange={(_, p) => setSortPage(p)} size="small" />
          </Box>
        )}
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Thứ tự</TableCell>
              <TableCell>Loại</TableCell>
              <TableCell>Số CT</TableCell>
              <TableCell>Ngày CT</TableCell>
              <TableCell>Khóa sắp xếp FIFO</TableCell>
              {hasRates && <TableCell>Tỷ lệ %</TableCell>}
              <TableCell align="right">Số tiền đủ ĐK</TableCell>
              <TableCell align="right">Số tiền không đủ ĐK</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {sortSlice.map(s => (
              <TableRow key={s.sortedIdx}>
                <TableCell>{s.sortedIdx}</TableCell>
                <TableCell>{s.type === 0 ? 'Giảm' : 'Tăng'}</TableCell>
                <TableCell>{s.documentNumber}</TableCell>
                <TableCell>{fmt(s.documentDate)}</TableCell>
                <TableCell>{fmt(s.sortKey.paymentDueDate)}</TableCell>
                {hasRates && <TableCell>{fmtRatePct(s.rateKey)}</TableCell>}
                <TableCell align="right">{s.type === 0 ? vnd.format(s.bonusDecrease) : vnd.format(s.bonusIncrease)}</TableCell>
                <TableCell align="right">{s.type === 0 ? vnd.format(s.nonBonusDecrease) : vnd.format(s.nonBonusIncrease)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Paper>

      <Typography variant="caption" sx={{ display: 'block', mb: 1, whiteSpace: 'pre-line', color: 'text.secondary' }}>
        {LEGEND}
      </Typography>

      <StepList steps={steps} />
    </Box>
  )
}
