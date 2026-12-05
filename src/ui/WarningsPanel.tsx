/**
 * WarningsPanel — shows validation warnings in the preview state.
 * opening_balance shown separately from other invalid reasons (port-spec §9).
 * Duplicates and skipped rows also reported.
 * English validate.ts messages are mapped to Vietnamese at display time.
 */
import Alert from '@mui/material/Alert'
import Typography from '@mui/material/Typography'
import type { PipelineResult } from '../core/pipeline'
import { viMessage } from './viMessages'

interface Props { warnings: PipelineResult['warnings'] }

const line = { sx: { display: 'block' } }


export default function WarningsPanel({ warnings }: Props) {
  const { invalid, openingBalance, invalidReasons, duplicateDocNumbers, duplicateDocs, skipped } = warnings
  const hasAny = invalid > 0 || openingBalance > 0 || duplicateDocNumbers > 0 || skipped.main > 0 || skipped.levels > 0
  if (!hasAny) return null
  return (
    <Alert severity="warning" sx={{ mt: 2 }}>
      <Typography variant="subtitle2" gutterBottom>⚠ Cảnh báo</Typography>
      {invalidReasons.map((r, i) => (
        <Typography key={i} variant="caption" {...line}>
          • {r.count} dòng: {viMessage(r.message)}
        </Typography>
      ))}
      {invalid > 0 && invalidReasons.length === 0 && (
        <Typography variant="caption" {...line}>• {invalid} dòng không hợp lệ</Typography>
      )}
      {openingBalance > 0 && (
        <Typography variant="caption" {...line}>
          • {openingBalance} dòng số dư đầu kỳ (bỏ qua khi tính thưởng)
        </Typography>
      )}
      {duplicateDocNumbers > 0 && (
        <Typography variant="caption" {...line}>
          • {duplicateDocNumbers} số chứng từ trùng: {duplicateDocs.slice(0, 3).join(', ')}{duplicateDocs.length > 3 ? '…' : ''}
        </Typography>
      )}
      {(skipped.main > 0 || skipped.levels > 0) && (
        <Typography variant="caption" {...line}>
          • Bỏ qua: {skipped.main} hàng Data, {skipped.levels} hàng Level
        </Typography>
      )}
    </Alert>
  )
}
