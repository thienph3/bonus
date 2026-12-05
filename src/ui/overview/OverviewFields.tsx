/**
 * OverviewFields — one table per text field showing distinct values/counts,
 * plus look-alike warnings. Each look-alike group shows a "Gộp…" button for
 * the three merge-eligible fields. Value tables show first 10 with "Xem thêm".
 */
import { useState } from 'react'
import Box from '@mui/material/Box'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import Paper from '@mui/material/Paper'
import Table from '@mui/material/Table'
import TableBody from '@mui/material/TableBody'
import TableCell from '@mui/material/TableCell'
import TableHead from '@mui/material/TableHead'
import TableRow from '@mui/material/TableRow'
import Typography from '@mui/material/Typography'
import type { DataProfile, TextFieldKey, FieldStats, LookAlikeStats, LookAlikeGroup } from '../../core/profile'
import { clip } from '../clip'
import MergeDialog from './MergeDialog'
import type { Merge } from '../../core/types'

const num = new Intl.NumberFormat('vi-VN')
const PREVIEW = 10
const MERGE_FIELDS: TextFieldKey[] = ['seasonalCode', 'salesMethod', 'branch']

const FIELD_LABELS: Record<TextFieldKey, string> = {
  seasonalCode: 'Mã vụ việc', salesMethod: 'Hình thức bán',
  branch: 'Chi nhánh', correspondingAccount: 'TK đối ứng', paymentPeriod: 'Kỳ thanh toán',
}
const FIELD_ORDER: TextFieldKey[] = ['seasonalCode', 'salesMethod', 'branch', 'correspondingAccount', 'paymentPeriod']
const cellSx = { maxWidth: 240, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' as const }

function FieldTable({ label, stats }: { label: string; stats: FieldStats }) {
  const [expanded, setExpanded] = useState(false)
  const shown = expanded ? stats.values : stats.values.slice(0, PREVIEW)
  const hasMore = stats.values.length > PREVIEW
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
          {shown.map(v => (
            <TableRow key={v.value}>
              <TableCell sx={cellSx} title={v.value}>{v.value || <em style={{ color: '#999' }}>(trống)</em>}</TableCell>
              <TableCell align="right">{num.format(v.count)}</TableCell>
            </TableRow>
          ))}
          {!expanded && hasMore && (
            <TableRow>
              <TableCell colSpan={2}>
                <Button size="small" onClick={() => setExpanded(true)}>
                  Xem thêm ({num.format(stats.values.length - PREVIEW)} giá trị)
                </Button>
              </TableCell>
            </TableRow>
          )}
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

function LookAlikeAlert({ fieldKey, label, stats, onMerge }: { fieldKey: TextFieldKey; label: string; stats: LookAlikeStats; onMerge?: (g: LookAlikeGroup) => void }) {
  if (stats.groups.length === 0) return null
  const canMerge = (MERGE_FIELDS as TextFieldKey[]).includes(fieldKey)
  return (
    <Alert severity="warning" sx={{ mb: 1 }}>
      <Typography variant="caption" sx={{ display: 'block', fontWeight: 'bold' }}>{label} — có thể trùng:</Typography>
      {stats.groups.map(g => (
        <Box key={g.normalized} sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <Typography variant="caption" sx={{ flex: 1 }}>
            • {g.spellings.map(s => `${clip(s.value)} (${s.count})`).join(' / ')}
            {g.spellingsMore > 0 && ` (+${g.spellingsMore} cách viết khác)`}
          </Typography>
          {canMerge && onMerge && (
            <Button size="small" variant="outlined" sx={{ py: 0, minWidth: 'unset' }} onClick={() => onMerge(g)}>Gộp…</Button>
          )}
        </Box>
      ))}
      {stats.more > 0 && (
        <Typography variant="caption" sx={{ display: 'block', fontStyle: 'italic' }}>
          +{num.format(stats.more)} nhóm khác
        </Typography>
      )}
    </Alert>
  )
}

interface Props {
  profile: DataProfile
  onMerge?: (merge: Merge) => void
}

export default function OverviewFields({ profile, onMerge }: Props) {
  const [dialogState, setDialogState] = useState<{ field: TextFieldKey; group: LookAlikeGroup } | null>(null)
  return (
    <Box>
      {FIELD_ORDER.map(key => (
        <Box key={key}>
          <LookAlikeAlert fieldKey={key} label={FIELD_LABELS[key]} stats={profile.lookAlikes[key]}
            onMerge={onMerge ? (g) => setDialogState({ field: key, group: g }) : undefined} />
          <FieldTable label={FIELD_LABELS[key]} stats={profile.fields[key]} />
        </Box>
      ))}
      {dialogState && (
        <MergeDialog field={dialogState.field} group={dialogState.group}
          open={true}
          onClose={() => setDialogState(null)}
          onConfirm={(merge) => { setDialogState(null); onMerge?.(merge) }} />
      )}
    </Box>
  )
}
