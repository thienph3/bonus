/**
 * MergeDialog — merge confirmation dialog for a single look-alike group.
 * User picks the canonical value (default: most frequent).
 * Shows warning and requires explicit "Xác nhận gộp" to proceed.
 * See plan.md #6.
 */
import { useState } from 'react'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogTitle from '@mui/material/DialogTitle'
import DialogContent from '@mui/material/DialogContent'
import DialogActions from '@mui/material/DialogActions'
import Alert from '@mui/material/Alert'
import FormControl from '@mui/material/FormControl'
import FormLabel from '@mui/material/FormLabel'
import RadioGroup from '@mui/material/RadioGroup'
import FormControlLabel from '@mui/material/FormControlLabel'
import Radio from '@mui/material/Radio'
import Typography from '@mui/material/Typography'
import type { LookAlikeGroup, TextFieldKey } from '../../core/profile'
import type { Merge } from '../../core/types'

const FIELD_LABELS: Record<string, string> = {
  seasonalCode: 'Mã vụ việc', salesMethod: 'Hình thức bán', branch: 'Chi nhánh',
}
const MERGE_FIELDS: TextFieldKey[] = ['seasonalCode', 'salesMethod', 'branch']

const num = new Intl.NumberFormat('vi-VN')

interface Props {
  field: TextFieldKey
  group: LookAlikeGroup
  open: boolean
  onClose: () => void
  onConfirm: (merge: Merge) => void
}

export default function MergeDialog({ field, group, open, onClose, onConfirm }: Props) {
  const isMergeable = (MERGE_FIELDS as string[]).includes(field)
  // Default canonical = most frequent (first after sort by count desc)
  const sorted = [...group.spellings].sort((a, b) => b.count - a.count)
  const [canonical, setCanonical] = useState(sorted[0]?.value ?? '')

  if (!isMergeable) return null

  function handleConfirm() {
    const from = sorted.map(s => s.value).filter(v => v !== canonical)
    if (!from.length) { onClose(); return }
    onConfirm({ field: field as 'seasonalCode' | 'salesMethod' | 'branch', from, to: canonical })
  }

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>Gộp cách viết — {FIELD_LABELS[field]}</DialogTitle>
      <DialogContent>
        <Alert severity="warning" sx={{ mb: 2 }}>
          Kết quả sẽ khác với khi không gộp; thay đổi được ghi lại trong kỳ.
        </Alert>
        <FormControl>
          <FormLabel>Chọn cách viết chuẩn:</FormLabel>
          <RadioGroup value={canonical} onChange={e => setCanonical(e.target.value)}>
            {sorted.map(s => (
              <FormControlLabel key={s.value} value={s.value} control={<Radio />}
                label={<Typography variant="body2">{s.value} ({num.format(s.count)} dòng)</Typography>} />
            ))}
          </RadioGroup>
        </FormControl>
        {group.spellingsMore > 0 && (
          <Typography variant="caption" color="text.secondary">
            +{group.spellingsMore} cách viết khác không hiển thị
          </Typography>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Hủy</Button>
        <Button variant="contained" onClick={handleConfirm}>Xác nhận gộp</Button>
      </DialogActions>
    </Dialog>
  )
}
