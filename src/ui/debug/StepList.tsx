/**
 * StepList — paginated FIFO step details with tồn trước/sau, matches with tier reason.
 * 100 steps per page. The page is clamped when the steps shrink (customer/group change).
 * [T] = khoản thưởng (bonus sub_type); [K] = khoản không thưởng (non_bonus sub_type).
 * Stack views show at most 50 items + "+K khoản khác (tổng X)" notice.
 * Match list shows at most 50 items + "+K lần đối trừ khác" notice.
 */
import { useState } from 'react'
import Box from '@mui/material/Box'
import Paper from '@mui/material/Paper'
import Pagination from '@mui/material/Pagination'
import Typography from '@mui/material/Typography'
import Divider from '@mui/material/Divider'
import type { TraceStep, TraceMatch, StackItem } from '../../core/trace'
import { formatDate } from '../../core/dates'

const PAGE = 100
const vnd = new Intl.NumberFormat('vi-VN')

function fmt(d: number | null): string { return d != null ? formatDate(d) : '—' }

function StackView({ items, more, total, label }: { items: StackItem[]; more: number; total: number; label: string }) {
  if (items.length === 0) return <Typography variant="caption" color="text.secondary">{label}: (trống)</Typography>
  return (
    <Box>
      <Typography variant="caption" color="text.secondary">{label}:</Typography>
      {items.map((s, i) => (
        <Typography key={i} variant="caption" sx={{ display: 'block', ml: 1 }}>
          [{s.sub_type === 'bonus' ? 'T' : 'K'}] {s.doc} · {fmt(s.date)} · {vnd.format(s.amount)}
        </Typography>
      ))}
      {more > 0 && (
        <Typography variant="caption" sx={{ display: 'block', ml: 1, color: 'text.secondary', fontStyle: 'italic' }}>
          +{vnd.format(more)} khoản khác (tổng {vnd.format(total)})
        </Typography>
      )}
    </Box>
  )
}

function MatchView({ m }: { m: TraceMatch }) {
  const tierLabel = m.tier === 'none' ? 'Không thưởng' : m.tier === 'bonus_1' ? 'Mốc 1' : m.tier === 'bonus_2' ? 'Mốc 2' : 'Mốc 3'
  return (
    <Typography variant="caption" sx={{ display: 'block', ml: 1 }}>
      ↳ {m.decreaseDoc} {fmt(m.decreaseDate)} · {vnd.format(m.amount)} · {tierLabel} — {m.tierReason}
    </Typography>
  )
}

function StepCard({ step }: { step: TraceStep }) {
  const { documentNumber, documentDate, type, bonus1, bonus2, bonus3, matches, matchesMore,
    stackBefore, stackBeforeMore, stackBeforeTotal, stackAfter, stackAfterMore, stackAfterTotal,
    bonusDecrease, nonBonusDecrease } = step
  const visibleMatches = matchesMore > 0 ? matches.slice(0, 50) : matches
  return (
    <Paper variant="outlined" sx={{ p: 1.5, mb: 1 }}>
      <Typography variant="caption" sx={{ fontWeight: 'bold' }}>
        #{step.sortedIdx} · {type === 0 ? 'Giảm' : 'Tăng'} · {documentNumber} · {fmt(documentDate)}
      </Typography>
      {type === 1 && (
        <Typography variant="caption" sx={{ display: 'block', color: 'text.secondary' }}>
          Đủ ĐK: mốc 1 = {vnd.format(bonus1)} · mốc 2 = {vnd.format(bonus2)} · mốc 3 = {vnd.format(bonus3)}
        </Typography>
      )}
      {type === 0 && bonusDecrease > 0 && nonBonusDecrease > 0 && (
        <Typography variant="caption" sx={{ display: 'block', color: 'text.secondary', fontStyle: 'italic' }}>
          Phần không đủ ĐK ({vnd.format(nonBonusDecrease)}) không đẩy vào tồn đối trừ (giữ nguyên theo bản cũ).
        </Typography>
      )}
      <StackView items={stackBefore} more={stackBeforeMore} total={stackBeforeTotal} label="Tồn trước" />
      {visibleMatches.map((m, i) => <MatchView key={i} m={m} />)}
      {matchesMore > 0 && (
        <Typography variant="caption" sx={{ display: 'block', ml: 1, color: 'text.secondary', fontStyle: 'italic' }}>
          +{vnd.format(matchesMore)} lần đối trừ khác
        </Typography>
      )}
      <StackView items={stackAfter} more={stackAfterMore} total={stackAfterTotal} label="Tồn sau" />
    </Paper>
  )
}

interface Props { steps: TraceStep[] }

export default function StepList({ steps }: Props) {
  const [rawPage, setPage] = useState(1)
  const pageCount = Math.max(1, Math.ceil(steps.length / PAGE))
  const page = Math.min(rawPage, pageCount) // clamp when the steps shrink (customer/group switch)

  const slice = steps.slice((page - 1) * PAGE, page * PAGE)
  return (
    <Box>
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.5 }}>
        [T] = khoản thưởng · [K] = khoản không thưởng
      </Typography>
      <Typography variant="subtitle2" sx={{ mb: 1 }}>
        Các bước FIFO ({steps.length} bước)
      </Typography>
      {pageCount > 1 && (
        <Pagination count={pageCount} page={page} onChange={(_, p) => setPage(p)} sx={{ mb: 1 }} size="small" />
      )}
      {slice.map(s => <StepCard key={s.sortedIdx} step={s} />)}
      {pageCount > 1 && (
        <Box sx={{ mt: 1 }}>
          <Divider sx={{ mb: 1 }} />
          <Pagination count={pageCount} page={page} onChange={(_, p) => setPage(p)} size="small" />
        </Box>
      )}
    </Box>
  )
}
