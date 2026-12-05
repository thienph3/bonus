/**
 * CustomerTable — full customer list in preview state.
 * Search by code/name, filters (branch, seasonal code), sortable bonus columns, 50 per page.
 * Row click → onOpenCustomer(code). Optional getFinalAmount slot for Group 3.
 */
import { useState, useMemo } from 'react'
import Box from '@mui/material/Box'
import MenuItem from '@mui/material/MenuItem'
import Pagination from '@mui/material/Pagination'
import Table from '@mui/material/Table'
import TableBody from '@mui/material/TableBody'
import TableCell from '@mui/material/TableCell'
import TableHead from '@mui/material/TableHead'
import TableRow from '@mui/material/TableRow'
import TableSortLabel from '@mui/material/TableSortLabel'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import type { PipelineRow } from '../../core/pipeline'
import { buildCustomerRows } from './buildCustomerRows'

type SortCol = 'bonus1' | 'bonus2' | 'bonus3' | 'totalBonus' | 'finalAmount'
const vnd = new Intl.NumberFormat('vi-VN')
const PAGE_SIZE = 50

interface Props {
  rows: PipelineRow[]
  onOpenCustomer: (code: string) => void
  /** Optional column slot for final amounts (wired in Group 3). */
  getFinalAmount?: (code: string) => number | null
}

export default function CustomerTable({ rows, onOpenCustomer, getFinalAmount }: Props) {
  const [search, setSearch] = useState('')
  const [branchFilter, setBranchFilter] = useState('')
  const [scFilter, setScFilter] = useState('')
  const [sortCol, setSortCol] = useState<SortCol>('totalBonus')
  const [sortAsc, setSortAsc] = useState(false)
  const [page, setPage] = useState(1)

  const customers = useMemo(() => buildCustomerRows(rows), [rows])
  const branches = useMemo(() => [...new Set(customers.flatMap(c => c.branches))].sort().slice(0, 200), [customers])
  const seasonalCodes = useMemo(() => [...new Set(customers.flatMap(c => c.seasonalCodes))].sort().slice(0, 200), [customers])

  // Pre-compute finalAmounts map so sorting by finalAmount is O(1) per comparison.
  const finalAmounts = useMemo(() => {
    if (!getFinalAmount) return new Map<string, number | null>()
    return new Map(customers.map(c => [c.code, getFinalAmount(c.code)]))
  }, [customers, getFinalAmount])

  function handleSort(col: SortCol) {
    if (sortCol === col) setSortAsc(a => !a)
    else { setSortCol(col); setSortAsc(false) }
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return customers.filter(c => {
      if (q && !c.code.toLowerCase().includes(q) && !c.name.toLowerCase().includes(q)) return false
      if (branchFilter && !c.branches.includes(branchFilter)) return false
      if (scFilter && !c.seasonalCodes.includes(scFilter)) return false
      return true
    })
  }, [customers, search, branchFilter, scFilter])

  const sorted = useMemo(() => {
    return [...filtered].sort((a, b) => {
      const d = sortCol === 'finalAmount'
        ? (finalAmounts.get(a.code) ?? 0) - (finalAmounts.get(b.code) ?? 0)
        : a[sortCol] - b[sortCol]
      return sortAsc ? d : -d
    })
  }, [filtered, sortCol, sortAsc, finalAmounts])

  const pageCount = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE))
  const pageItems = sorted.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
  const dir = (col: SortCol): 'asc' | 'desc' => sortCol === col ? (sortAsc ? 'asc' : 'desc') : 'desc'

  return (
    <Box sx={{ mt: 2 }}>
      <Box sx={{ display: 'flex', gap: 1, mb: 1, flexWrap: 'wrap' }}>
        <TextField label="Tìm mã/tên KH" size="small" value={search} onChange={e => { setSearch(e.target.value); setPage(1) }} sx={{ flex: 1, minWidth: 180 }} />
        <TextField select label="Chi nhánh" size="small" value={branchFilter} onChange={e => { setBranchFilter(e.target.value); setPage(1) }} sx={{ minWidth: 150 }}>
          <MenuItem value="">Tất cả chi nhánh</MenuItem>
          {branches.map(b => <MenuItem key={b} value={b}>{b}</MenuItem>)}
        </TextField>
        <TextField select label="Mã vụ việc" size="small" value={scFilter} onChange={e => { setScFilter(e.target.value); setPage(1) }} sx={{ minWidth: 150 }}>
          <MenuItem value="">Tất cả mã VV</MenuItem>
          {seasonalCodes.map(s => <MenuItem key={s} value={s}>{s}</MenuItem>)}
        </TextField>
      </Box>
      <Typography variant="caption" color="text.secondary">{filtered.length} khách hàng</Typography>
      <Box sx={{ overflowX: 'auto' }}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Mã KH</TableCell><TableCell>Tên</TableCell>
              <TableCell align="right"><TableSortLabel active={sortCol==='bonus1'} direction={dir('bonus1')} onClick={() => handleSort('bonus1')}>Mốc 1</TableSortLabel></TableCell>
              <TableCell align="right"><TableSortLabel active={sortCol==='bonus2'} direction={dir('bonus2')} onClick={() => handleSort('bonus2')}>Mốc 2</TableSortLabel></TableCell>
              <TableCell align="right"><TableSortLabel active={sortCol==='bonus3'} direction={dir('bonus3')} onClick={() => handleSort('bonus3')}>Mốc 3</TableSortLabel></TableCell>
              <TableCell align="right"><TableSortLabel active={sortCol==='totalBonus'} direction={dir('totalBonus')} onClick={() => handleSort('totalBonus')}>Tổng đủ ĐK</TableSortLabel></TableCell>
              {getFinalAmount && <TableCell align="right"><TableSortLabel active={sortCol==='finalAmount'} direction={dir('finalAmount')} onClick={() => handleSort('finalAmount')}>Tiền cuối</TableSortLabel></TableCell>}
            </TableRow>
          </TableHead>
          <TableBody>
            {pageItems.map(c => (
              <TableRow key={c.code} hover onClick={() => onOpenCustomer(c.code)} sx={{ cursor: 'pointer' }}>
                <TableCell>{c.code}</TableCell><TableCell>{c.name}</TableCell>
                <TableCell align="right">{vnd.format(c.bonus1)}</TableCell>
                <TableCell align="right">{vnd.format(c.bonus2)}</TableCell>
                <TableCell align="right">{vnd.format(c.bonus3)}</TableCell>
                <TableCell align="right">{vnd.format(c.totalBonus)}</TableCell>
                {getFinalAmount && <TableCell align="right">{(() => { const v = getFinalAmount(c.code); return v !== null ? vnd.format(v) : '—' })()}</TableCell>}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Box>
      {pageCount > 1 && <Pagination count={pageCount} page={page} onChange={(_, p) => setPage(p)} sx={{ mt: 1 }} />}
    </Box>
  )
}
