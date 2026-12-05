/**
 * SummaryCards — summary metric cards shown in the preview state.
 * Shows rows, customers, total bonus, bonus_1/2/3, and "Tiền thưởng cuối" when rates exist.
 * Formats VND via Intl.NumberFormat('vi-VN').
 */
import Box from '@mui/material/Box'
import Card from '@mui/material/Card'
import CardContent from '@mui/material/CardContent'
import Typography from '@mui/material/Typography'
import type { PipelineResult } from '../core/pipeline'

const vnd = new Intl.NumberFormat('vi-VN')

interface CardProps { label: string; value: string; color?: string }

function StatCard({ label, value, color }: CardProps) {
  return (
    <Card sx={{ minWidth: 130, flex: '1 1 130px' }}>
      <CardContent sx={{ py: 1.5, '&:last-child': { pb: 1.5 } }}>
        <Typography variant="h6" sx={{ color, fontWeight: 'bold', fontSize: '1.1rem' }}>{value}</Typography>
        <Typography variant="caption" color="text.secondary">{label}</Typography>
      </CardContent>
    </Card>
  )
}

interface Props { result: PipelineResult }

export default function SummaryCards({ result }: Props) {
  const { totals, summary, rows } = result
  const customers = new Set(rows.map(r => r.customerCode)).size
  const bonus1 = summary.reduce((s, r) => s + r.bonus1, 0)
  const bonus2 = summary.reduce((s, r) => s + r.bonus2, 0)
  const bonus3 = summary.reduce((s, r) => s + r.bonus3, 0)
  const hasFinals = summary.some(r => r.finalTotal != null)
  const finalTotal = hasFinals ? summary.reduce((s, r) => s + (r.finalTotal ?? 0), 0) : null
  const final1 = hasFinals ? summary.reduce((s, r) => s + (r.final1 ?? 0), 0) : null
  const final2 = hasFinals ? summary.reduce((s, r) => s + (r.final2 ?? 0), 0) : null
  const final3 = hasFinals ? summary.reduce((s, r) => s + (r.final3 ?? 0), 0) : null
  return (
    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
      <StatCard label="Số dòng" value={String(rows.length)} />
      <StatCard label="Khách hàng" value={String(customers)} />
      <StatCard label="Tổng tiền đủ ĐK thưởng (chưa nhân %)" value={vnd.format(totals.totalBonus)} />
      <StatCard label="Đủ ĐK mốc 1" value={vnd.format(bonus1)} />
      <StatCard label="Đủ ĐK mốc 2" value={vnd.format(bonus2)} />
      <StatCard label="Đủ ĐK mốc 3" value={vnd.format(bonus3)} />
      {hasFinals && finalTotal !== null && (
        <>
          <StatCard label="Tiền thưởng cuối" value={vnd.format(finalTotal)} color="success.main" />
          {final1 !== null && <StatCard label="Tiền thưởng cuối mốc 1" value={vnd.format(final1)} />}
          {final2 !== null && <StatCard label="Tiền thưởng cuối mốc 2" value={vnd.format(final2)} />}
          {final3 !== null && <StatCard label="Tiền thưởng cuối mốc 3" value={vnd.format(final3)} />}
        </>
      )}
    </Box>
  )
}
