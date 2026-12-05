/**
 * ColumnGuideDialog — Excel file structure reference.
 * Shows tabs for Data (A-Q), level_config, holiday_config, bonus_rates, and date formats.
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
import Alert from '@mui/material/Alert'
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
  ['E','Tài khoản đối ứng','Text',''],
  ['F','Phát sinh tăng','Số','Nợ TK 131 (bán hàng)'],
  ['G','Phát sinh giảm','Số','Có TK 131 (thanh toán)'],
  ['H','Điều chỉnh tăng','Số','Phần đủ ĐK thưởng của PS tăng'],
  ['I','Điều chỉnh giảm','Số','Phần không ĐK thưởng của PS giảm'],
  ['J','Số dư cuối kỳ','Số',''],
  ['K','Mã vụ việc','Text','Bắt buộc — dùng khớp cấu hình mức thưởng'],
  ['L','Kỳ hạn thanh toán','Số','Bắt buộc — số ngày, dùng khớp cấu hình mức thưởng'],
  ['M','Mã khách hàng','Text','Bắt buộc — nhóm đối trừ'],
  ['N','Tên khách hàng','Text',''],
  ['O','Mã chi nhánh','Text','Bắt buộc — nhóm đối trừ'],
  ['P','Mã','Text',''],
  ['Q','Hình thức bán','Text','Bắt buộc — dùng khớp cấu hình mức thưởng'],
]
const LEVEL_COLS = [
  ['A','Mã vụ việc','Text','Khớp với cột K sheet Data'],
  ['B','Hình thức bán','Text','Khớp với cột Q sheet Data'],
  ['C','Kỳ hạn thanh toán','Số','Khớp với cột L sheet Data'],
  ['D','Kỳ hạn thưởng mốc 1','Số','Số ngày mốc 1'],
  ['E','Kỳ hạn thưởng mốc 2','Số','Số ngày mốc 2'],
  ['F','Kỳ hạn thưởng mốc 3','Số','Số ngày mốc 3'],
  ['G','Ngày CĐ mốc 1','Ngày','Tùy chọn — ưu tiên hơn kỳ hạn'],
  ['H','Ngày CĐ mốc 2','Ngày','Tùy chọn'],
  ['I','Ngày CĐ mốc 3','Ngày','Tùy chọn'],
]
const RATES_COLS = [
  ['A','seasonal_code','Text','Mã vụ việc (cột K Data); * = wildcard'],
  ['B','sales_method','Text','Hình thức bán (cột Q Data); * = wildcard'],
  ['C','rate_1','Số','Tỷ lệ % mốc 1 — ví dụ: 1.5 = 1,5%'],
  ['D','rate_2','Số','Tỷ lệ % mốc 2'],
  ['E','rate_3','Số','Tỷ lệ % mốc 3'],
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
        <IconButton onClick={onClose} size="small" aria-label="Đóng"><CloseIcon /></IconButton>
      </DialogTitle>
      <DialogContent>
        <Alert severity="info" sx={{ mb: 1.5 }}>
          Chỉ dùng cho sổ chi tiết TK 131 (phải thu khách hàng)
        </Alert>
        <Tabs value={tab} onChange={(_, v: number) => setTab(v)} variant="scrollable">
          <Tab label="Data" /><Tab label="level_config" /><Tab label="holiday_config" /><Tab label="bonus_rates" />
        </Tabs>
        <Box sx={{ mt: 1 }}>
          {tab === 0 && <ColTable rows={DATA_COLS} />}
          {tab === 1 && <ColTable rows={LEVEL_COLS} />}
          {tab === 2 && <ColTable rows={[['A','Ngày nghỉ','Ngày','Ngày lễ — dời hạn thưởng sang ngày kế tiếp']]} />}
          {tab === 3 && <ColTable rows={RATES_COLS} />}
        </Box>
      </DialogContent>
    </Dialog>
  )
}
