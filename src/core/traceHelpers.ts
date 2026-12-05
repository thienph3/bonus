/**
 * traceHelpers — TraceMatch type and buildTierReason helper, extracted from trace.ts.
 */
import type { StackItem } from './fifo'
import { formatDate } from './dates'

export interface TraceMatch {
  decreaseDoc: string
  decreaseDate: number | null
  amount: number
  tier: 'bonus_1' | 'bonus_2' | 'bonus_3' | 'none'
  tierReason: string
}

export type Pdds = { p1: number | null; p2: number | null; p3: number | null }

export function buildTierReason(opts: { item: StackItem; tier: TraceMatch['tier']; isBonus: boolean; pdds: Pdds }): string {
  const { item, tier, isBonus, pdds } = opts
  if (tier === 'bonus_1') return `Ngày TT ${formatDate(item.date!)} ≤ hạn mốc 1 ${formatDate(pdds.p1!)} → mốc 1`
  if (tier === 'bonus_2') return `Ngày TT ${formatDate(item.date!)} ≤ hạn mốc 2 ${formatDate(pdds.p2!)} → mốc 2`
  if (tier === 'bonus_3') return `Ngày TT ${formatDate(item.date!)} ≤ hạn mốc 3 ${formatDate(pdds.p3!)} → mốc 3`
  if (!isBonus) return 'Phần không đủ ĐK thưởng → không thưởng'
  if (item.sub_type !== 'bonus') return 'Khoản giảm không phải thưởng → không thưởng'
  if (item.date === null) return 'Không có ngày thanh toán → không thưởng'
  const last = pdds.p3 ?? pdds.p2 ?? pdds.p1
  if (last === null) return 'Khoản tăng không có hạn thưởng → không thưởng'
  return `Quá cả 3 hạn: ngày TT ${formatDate(item.date)} > hạn cuối ${formatDate(last)} → không thưởng`
}
