/**
 * ColumnGuideDialog — Excel file structure reference.
 * Shows tabs for Data (A-Q), level_config, holiday_config, and date formats.
 * Mirrors the Flutter column_guide_dialog.dart layout.
 */
import { useState } from 'react'
import Dialog from '@mui/material/Dialog'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import IconButton from '@mui/material/IconButton'
import Tabs from '@mui/material/Tabs'
import Tab from '@mui/material/Tab'
import Box from '@mui/material/Box'
import Table from '@mui/material/Table'
import TableBody from '@mui/material/TableBody'
import TableCell from '@mui/material/TableCell'
import TableHead from '@mui/material/TableHead'
import TableRow from '@mui/material/TableRow'
import CloseIcon from '@mui/icons-material/Close'

const DATA_COLS = [
  ['A','STT','Số','Số thứ tự'],
  ['B','Ngày chứng từ','Ngày','Bắt buộc — dùng tính hạn thưởng'],
  ['C','Số chứng từ','Text','Bắt buộc — ID đối trừ'],
  ['D','Diễn giải','Text',''],
  ['E','TK đối ứng','Text',''],
  ['F','Phát sinh tăng','Số','Nợ TK 131 (bán hàng)'],
  ['G','Phát sinh giảm','Số','Có TK 131 (thanh toán)'],
  ['H','Điều chỉnh tăng','Số','Phần đủ ĐK thưởng của PS tăng'],
  ['I','Điều chỉnh giảm','Số','Phần không ĐK thưởng của PS giảm'],
  ['J','Số dư cuối kỳ','Số',''],
  ['K','Mã vụ việc','Text','Bắt buộc — dùng match level'],
  ['L','Hạn thanh toán','Số','Bắt buộc — số ngày, dùng match level'],
  ['M','Mã khách hàng','Text','Bắt buộc — nhóm đối trừ'],
  ['N','Tên khách hàng','Text',''],
  ['O','Mã chi nhánh','Text','Bắt buộc — nhóm đối trừ'],
  ['P','Mã','Text',''],
  ['Q','Hình thức bán','Text','Bắt buộc — dùng match level'],
]
const LEVEL_COLS = [
  ['A','Mã vụ việc','Text','Match với cột K sheet Data'],
  ['B','Hình thức bán','Text','Match với cột Q sheet Data'],
  ['C','Kỳ hạn TT','Số','Match với cột L sheet Data'],
  ['D','Kỳ hạn thưởng 1','Số','Số ngày tier 1'],
  ['E','Kỳ hạn thưởng 2','Số','Số ngày tier 2'],
  ['F','Kỳ hạn thưởng 3','Số','Số ngày tier 3'],
  ['G','Ngày CĐ tier 1','Ngày','Tùy chọn — ưu tiên hơn kỳ hạn'],
  ['H','Ngày CĐ tier 2','Ngày','Tùy chọn'],
  ['I','Ngày CĐ tier 3','Ngày','Tùy chọn'],
]

function ColTable({ rows }: { rows: string[][] }) {
  return (
    <Box sx={{ overflowX: 'auto' }}>
      <Table size="small">
        <TableHead>
          <TableRow>
            {['Cột','Tên','Loại','Ghi chú'].map(h => <TableCell key={h}><strong>{h}</strong></TableCell>)}
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map(([col, name, type, note]) => (
            <TableRow key={col}>
              <TableCell><code>{col}</code></TableCell>
              <TableCell>{name}</TableCell>
              <TableCell>{type}</TableCell>
              <TableCell sx={{ fontSize: 12 }}>{note}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Box>
  )
}

interface Props { open: boolean; onClose: () => void }

export default function ColumnGuideDialog({ open, onClose }: Props) {
  const [tab, setTab] = useState(0)
  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        Hướng dẫn cấu trúc file Excel
        <IconButton onClick={onClose} size="small"><CloseIcon /></IconButton>
      </DialogTitle>
      <DialogContent>
        <Tabs value={tab} onChange={(_, v: number) => setTab(v)} variant="scrollable">
          <Tab label="Data" /><Tab label="level_config" /><Tab label="holiday_config" />
        </Tabs>
        <Box sx={{ mt: 1 }}>
          {tab === 0 && <ColTable rows={DATA_COLS} />}
          {tab === 1 && <ColTable rows={LEVEL_COLS} />}
          {tab === 2 && <ColTable rows={[['A','Ngày nghỉ','Ngày','Ngày lễ — dời hạn thưởng sang ngày kế tiếp']]} />}
        </Box>
      </DialogContent>
    </Dialog>
  )
}
