/**
 * OverviewView — shown after parsing, before calculation.
 * Displays data profile summary, field value tables, look-alikes, and level coverage.
 */
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import type { DataProfile } from '../../core/profile'
import OverviewSummary from './OverviewSummary'
import OverviewFields from './OverviewFields'
import OverviewLevels from './OverviewLevels'

interface Props {
  profile: DataProfile
  onCalculate: () => void
  onNewFile: () => void
}

export default function OverviewView({ profile, onCalculate, onNewFile }: Props) {
  return (
    <Box sx={{ p: 2 }}>
      <Typography variant="h6" align="center" gutterBottom>Tổng quan dữ liệu</Typography>
      <OverviewSummary profile={profile} />
      <OverviewFields profile={profile} />
      <OverviewLevels profile={profile} />
      <Box sx={{ display: 'flex', gap: 1.5, mt: 2.5, flexWrap: 'wrap' }}>
        <Button variant="outlined" onClick={onNewFile}>Chọn file khác</Button>
        <Button variant="contained" onClick={onCalculate}>Tính toán</Button>
      </Box>
    </Box>
  )
}
