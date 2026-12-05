/**
 * OverviewLevels — level coverage warnings, level_config and holiday summaries.
 */
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import type { DataProfile } from '../../core/profile'
import { formatDate } from '../../core/dates'
import { clip } from '../clip'

const num = new Intl.NumberFormat('vi-VN')

interface Props { profile: DataProfile }

export default function OverviewLevels({ profile }: Props) {
  const { levelCoverage, levelConfigSummary, holidaySummary } = profile
  const { pairsWithNoLevel, pairsWithNoLevelMore, belowPeriodRows, belowPeriodRowsMore } = levelCoverage

  return (
    <Box>
      {pairsWithNoLevel.length > 0 && (
        <Alert severity="error" sx={{ mb: 1 }}>
          <Typography variant="caption" sx={{ display: 'block', fontWeight: 'bold' }}>
            Cặp (mã vụ, hình thức bán) không có cấu hình mức thưởng — sẽ bị loại:
          </Typography>
          {pairsWithNoLevel.map(p => (
            <Typography key={`${p.seasonalCode}\0${p.salesMethod}`} variant="caption" sx={{ display: 'block' }}>
              • {p.seasonalCode} / {p.salesMethod}: {num.format(p.rowCount)} dòng
            </Typography>
          ))}
          {pairsWithNoLevelMore > 0 && (
            <Typography variant="caption" sx={{ display: 'block', fontStyle: 'italic' }}>
              ... và {num.format(pairsWithNoLevelMore)} cặp khác
            </Typography>
          )}
        </Alert>
      )}

      {belowPeriodRows.length > 0 && (
        <Alert severity="warning" sx={{ mb: 1 }}>
          <Typography variant="caption" sx={{ display: 'block', fontWeight: 'bold' }}>
            Dòng có kỳ TT thấp hơn mọi mức trong cấu hình mức thưởng — sẽ bị loại:
          </Typography>
          {belowPeriodRows.map(p => (
            <Typography key={`${p.seasonalCode}\0${p.salesMethod}`} variant="caption" sx={{ display: 'block' }}>
              • {p.seasonalCode} / {p.salesMethod}: {num.format(p.rowCount)} dòng
            </Typography>
          ))}
          {belowPeriodRowsMore > 0 && (
            <Typography variant="caption" sx={{ display: 'block', fontStyle: 'italic' }}>
              ... và {num.format(belowPeriodRowsMore)} cặp khác
            </Typography>
          )}
        </Alert>
      )}

      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.5 }}>
        Cấu hình mức thưởng: {num.format(levelConfigSummary.rowCount)} dòng
        {levelConfigSummary.seasonalCodes.length > 0 && ` — mã vụ: ${levelConfigSummary.seasonalCodes.map(c => clip(c)).join(', ')}`}
        {levelConfigSummary.seasonalCodesMore > 0 && ` +${levelConfigSummary.seasonalCodesMore} mã khác`}
      </Typography>

      <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
        Ngày lễ: {num.format(holidaySummary.count)} ngày
        {holidaySummary.dateRange.min != null && holidaySummary.dateRange.max != null && (
          ` (${formatDate(holidaySummary.dateRange.min)} – ${formatDate(holidaySummary.dateRange.max)})`
        )}
      </Typography>
    </Box>
  )
}
