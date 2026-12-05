/**
 * Body of the customer debug dialog. Every list here is bounded, because a crafted workbook can give one customer
 * up to 100k rows: groups are paginated (GROUPS_PER_PAGE), invalid and opening-balance rows show at most ROW_CAP lines.
 */
import { useState } from 'react'
import Box from '@mui/material/Box'
import Pagination from '@mui/material/Pagination'
import Typography from '@mui/material/Typography'
import TraceGroupView from './TraceGroupView'
import { viMessage } from '../viMessages'
import type { CustomerTrace } from '../../core/trace'
import type { BonusRate } from '../../core/types'

export const GROUPS_PER_PAGE = 10
export const ROW_CAP = 100
const vnd = new Intl.NumberFormat('vi-VN')

type TraceRow = CustomerTrace['invalidRows'][number]

function RowList({ title, rows }: { title: string; rows: TraceRow[] }) {
  if (rows.length === 0) return null
  const more = rows.length - ROW_CAP
  return (
    <Box sx={{ mt: 2 }}>
      <Typography variant="subtitle2">{title}</Typography>
      {rows.slice(0, ROW_CAP).map((r, i) => (
        <Typography key={i} variant="caption" sx={{ display: 'block' }}>
          • Dòng {r.sourceRow}{r.documentNumber ? ` (${r.documentNumber})` : ''}: {viMessage(r.message)}
        </Typography>
      ))}
      {more > 0 && <Typography variant="caption" color="text.secondary">+{vnd.format(more)} dòng khác</Typography>}
    </Box>
  )
}

export default function TraceBody({ trace, rates }: { trace: CustomerTrace; rates?: BonusRate[] }) {
  const [rawPage, setPage] = useState(1)
  const pageCount = Math.max(1, Math.ceil(trace.groups.length / GROUPS_PER_PAGE))
  const page = Math.min(rawPage, pageCount) // clamp when another customer has fewer groups
  const start = (page - 1) * GROUPS_PER_PAGE
  return (
    <Box>
      {pageCount > 1 && (
        <Box sx={{ mb: 1 }}>
          <Typography variant="caption" color="text.secondary">
            {vnd.format(trace.groups.length)} nhóm (chi nhánh, mã vụ việc), {GROUPS_PER_PAGE} nhóm mỗi trang
          </Typography>
          <Pagination count={pageCount} page={page} onChange={(_, p) => setPage(p)} size="small" />
        </Box>
      )}
      {trace.groups.slice(start, start + GROUPS_PER_PAGE).map((g, i) => (
        <TraceGroupView key={`${trace.customerCode}\0${g.branch}\0${g.seasonalCode}\0${start + i}`} group={g} rates={rates} />
      ))}
      <RowList title="Dòng không hợp lệ" rows={trace.invalidRows} />
      <RowList title="Dòng số dư đầu kỳ" rows={trace.openingBalanceRows} />
    </Box>
  )
}
