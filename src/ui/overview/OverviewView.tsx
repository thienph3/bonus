/**
 * OverviewView — shown after parsing, before calculation.
 * Displays data quality score, profile summary, field value tables, look-alikes, and level coverage.
 * Merge-eligible look-alike groups have a "Gộp…" button; confirming sends remerge and recomputes.
 * "Xuất danh sách dòng cần sửa" exports CKTT_can_sua.xlsx.
 */
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import type { DataProfile } from '../../core/profile'
import type { Merge } from '../../core/types'
import OverviewSummary from './OverviewSummary'
import OverviewFields from './OverviewFields'
import OverviewLevels from './OverviewLevels'

interface Props {
  profile: DataProfile
  onCalculate: () => void
  onNewFile: () => void
  onMerge?: (merge: Merge) => void
  onExportIssues?: () => void
}

export default function OverviewView({ profile, onCalculate, onNewFile, onMerge, onExportIssues }: Props) {
  return (
    <Box sx={{ p: 2 }}>
      <Typography variant="h6" align="center" gutterBottom>Tổng quan dữ liệu</Typography>
      <OverviewSummary profile={profile} />
      <OverviewFields profile={profile} onMerge={onMerge} />
      <OverviewLevels profile={profile} />
      <Box sx={{ display: 'flex', gap: 1.5, mt: 2.5, flexWrap: 'wrap' }}>
        <Button variant="outlined" onClick={onNewFile}>Chọn file khác</Button>
        {onExportIssues && (
          <Button variant="outlined" onClick={onExportIssues}>Xuất danh sách dòng cần sửa</Button>
        )}
        <Button variant="contained" onClick={onCalculate}>Tính toán</Button>
      </Box>
    </Box>
  )
}
