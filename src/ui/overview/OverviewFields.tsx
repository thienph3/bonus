/**
 * OverviewFields — one table per text field showing distinct values/counts,
 * plus look-alike warnings for each field.
 */
import Box from '@mui/material/Box'
import Alert from '@mui/material/Alert'
import Paper from '@mui/material/Paper'
import Table from '@mui/material/Table'
import TableBody from '@mui/material/TableBody'
import TableCell from '@mui/material/TableCell'
import TableHead from '@mui/material/TableHead'
import TableRow from '@mui/material/TableRow'
import Typography from '@mui/material/Typography'
import type { DataProfile, TextFieldKey, FieldStats, LookAlikeStats } from '../../core/profile'
import { clip } from '../clip'

const num = new Intl.NumberFormat('vi-VN')

const FIELD_LABELS: Record<TextFieldKey, string> = {
  seasonalCode: 'Mã vụ việc', salesMethod: 'Hình thức bán',
  branch: 'Chi nhánh', correspondingAccount: 'TK đối ứng', paymentPeriod: 'Kỳ thanh toán',
}

const FIELD_ORDER: TextFieldKey[] = ['seasonalCode', 'salesMethod', 'branch', 'correspondingAccount', 'paymentPeriod']

const cellSx = { maxWidth: 240, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' as const }

function FieldTable({ label, stats }: { label: string; stats: FieldStats }) {
  return (
    <Paper sx={{ mb: 2, overflowX: 'auto' }}>
      <Typography variant="subtitle2" sx={{ p: 1.5, pb: 0 }}>{label}</Typography>
      <Table size="small">
        <TableHead>
          <TableRow>
            <TableCell>Giá trị</TableCell>
            <TableCell align="right">Số dòng</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {stats.values.map(v => (
            <TableRow key={v.value}>
              <TableCell sx={cellSx} title={v.value}>{v.value || <em style={{ color: '#999' }}>(trống)</em>}</TableCell>
              <TableCell align="right">{num.format(v.count)}</TableCell>
            </TableRow>
          ))}
          {stats.more > 0 && (
            <TableRow>
              <TableCell colSpan={2} sx={{ color: 'text.secondary', fontStyle: 'italic' }}>
                còn {num.format(stats.more)} giá trị khác ({num.format(stats.moreRows)} dòng)
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </Paper>
  )
}

function LookAlikeAlert({ label, stats }: { label: string; stats: LookAlikeStats }) {
  if (stats.groups.length === 0) return null
  return (
    <Alert severity="warning" sx={{ mb: 1 }}>
      <Typography variant="caption" sx={{ display: 'block', fontWeight: 'bold' }}>{label} — có thể trùng:</Typography>
      {stats.groups.map(g => (
        <Typography key={g.normalized} variant="caption" sx={{ display: 'block' }}>
          • {g.spellings.map(s => `${clip(s.value)} (${s.count})`).join(' / ')}
          {g.spellingsMore > 0 && ` (+${g.spellingsMore} cách viết khác)`}
        </Typography>
      ))}
      {stats.more > 0 && (
        <Typography variant="caption" sx={{ display: 'block', fontStyle: 'italic' }}>
          +{num.format(stats.more)} nhóm khác
        </Typography>
      )}
    </Alert>
  )
}

interface Props { profile: DataProfile }

export default function OverviewFields({ profile }: Props) {
  return (
    <Box>
      {FIELD_ORDER.map(key => (
        <Box key={key}>
          <LookAlikeAlert label={FIELD_LABELS[key]} stats={profile.lookAlikes[key]} />
          <FieldTable label={FIELD_LABELS[key]} stats={profile.fields[key]} />
        </Box>
      ))}
    </Box>
  )
}
