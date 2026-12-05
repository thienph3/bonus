/**
 * traceCustomer — replay FIFO for one customer and return step-by-step details.
 * Pure, no DOM. See plan.md §3.
 */
import type { PipelineRow } from './pipeline'
import type { StackItem } from './fifo'
import { type TraceMatch, type Pdds, buildTierReason } from './traceHelpers'

export type { StackItem }
export type { TraceMatch } from './traceHelpers'

export interface TraceStep {
  sourceRow: number; sortedIdx: number
  documentNumber: string; documentDate: number | null
  type: 0 | 1
  bonusDecrease: number; nonBonusDecrease: number; bonusIncrease: number; nonBonusIncrease: number
  paymentDueDate: number; paymentDueDate1: number | null; paymentDueDate2: number | null; paymentDueDate3: number | null
  sortKey: {
    customerCode: string; branch: string; seasonalCode: string; type: number
    paymentDueDate: number; bonusDecrease: number; nonBonusDecrease: number
    bonusIncrease: number; nonBonusIncrease: number
  }
  /** First ≤ 50 stack items before the step. */
  stackBefore: StackItem[]; stackBeforeMore: number; stackBeforeTotal: number
  /** First ≤ 50 stack items after the step. */
  stackAfter: StackItem[]; stackAfterMore: number; stackAfterTotal: number
  /** All matches kept for parity; matchesMore = count beyond first 50. */
  matches: TraceMatch[]; matchesMore: number; bonus1: number; bonus2: number; bonus3: number
  /** Rate key for this row (seasonalCode,salesMethod of matched rate, or null). */
  rateKey?: string | null
}

export interface TraceGroup { branch: string; seasonalCode: string; steps: TraceStep[] }

export interface CustomerTrace {
  customerCode: string
  groups: TraceGroup[]
  invalidRows: { sourceRow: number; message: string; documentNumber: string | null }[]
  openingBalanceRows: { sourceRow: number; message: string; documentNumber: string | null }[]
  incomplete: boolean
}

// === helpers ===

const SNAP = 50

function replayGroup(validRows: PipelineRow[]): TraceStep[] {
  // Queue with a head index: Array.shift() can be O(n) on very large arrays.
  const stack: StackItem[] = []
  let head = 0, stackTotal = 0
  const snap = () => stack.slice(head, head + SNAP).map(s => ({ ...s }))
  const size = () => stack.length - head
  const steps: TraceStep[] = []
  for (const r of validRows) {
    if (!r.documentNumber) continue // same skip as computeFifo; validation already marks such rows invalid
    const docNum = r.documentNumber
    const before = snap()
    const beforeMore = Math.max(0, size() - SNAP), beforeTotal = stackTotal
    const matches: TraceMatch[] = []
    let b1 = 0, b2 = 0, b3 = 0
    if (r.type === 0) {
      const isB = r.bonusDecrease > 0, amount = isB ? r.bonusDecrease : r.nonBonusDecrease
      stack.push({ sub_type: isB ? 'bonus' : 'non_bonus', amount, date: r.documentDate, doc: docNum })
      stackTotal += amount
    } else {
      const isBonus = r.bonusIncrease > 0
      let amt = isBonus ? r.bonusIncrease : r.nonBonusIncrease
      const pdds: Pdds = { p1: r.paymentDueDate1, p2: r.paymentDueDate2, p3: r.paymentDueDate3 }
      while (amt > 0 && size() > 0) {
        const first = stack[head]
        const mi = Math.min(amt, first.amount)
        amt -= mi; first.amount -= mi; stackTotal -= mi
        let tier: TraceMatch['tier'] = 'none'
        if (isBonus && first.sub_type === 'bonus' && first.date !== null) {
          if (pdds.p1 !== null && first.date <= pdds.p1) tier = 'bonus_1'
          else if (pdds.p2 !== null && first.date <= pdds.p2) tier = 'bonus_2'
          else if (pdds.p3 !== null && first.date <= pdds.p3) tier = 'bonus_3'
        }
        if (tier === 'bonus_1') b1 += mi
        else if (tier === 'bonus_2') b2 += mi
        else if (tier === 'bonus_3') b3 += mi
        matches.push({ decreaseDoc: first.doc, decreaseDate: first.date, amount: mi, tier,
          tierReason: buildTierReason({ item: first, tier, isBonus, pdds }) })
        if (first.amount <= 0) head++
      }
    }
    const sortKey = { customerCode: r.customerCode, branch: r.branch, seasonalCode: r.seasonalCode, type: r.type, paymentDueDate: r.paymentDueDate, bonusDecrease: r.bonusDecrease, nonBonusDecrease: r.nonBonusDecrease, bonusIncrease: r.bonusIncrease, nonBonusIncrease: r.nonBonusIncrease }
    steps.push({
      sourceRow: r.sourceRow, sortedIdx: r.sortedIdx as number,
      documentNumber: docNum, documentDate: r.documentDate, type: r.type as 0 | 1,
      bonusDecrease: r.bonusDecrease, nonBonusDecrease: r.nonBonusDecrease, bonusIncrease: r.bonusIncrease, nonBonusIncrease: r.nonBonusIncrease,
      paymentDueDate: r.paymentDueDate, paymentDueDate1: r.paymentDueDate1, paymentDueDate2: r.paymentDueDate2, paymentDueDate3: r.paymentDueDate3,
      sortKey, stackBefore: before, stackBeforeMore: beforeMore, stackBeforeTotal: beforeTotal,
      stackAfter: snap(), stackAfterMore: Math.max(0, size() - SNAP), stackAfterTotal: stackTotal,
      matches, matchesMore: Math.max(0, matches.length - SNAP), bonus1: b1, bonus2: b2, bonus3: b3,
      rateKey: r.rateKey ?? null,
    })
  }
  return steps
}

// === main ===

export function traceCustomer(rows: PipelineRow[], customerCode: string): CustomerTrace {
  const mine = rows.filter(r => r.customerCode === customerCode)
  const incomplete = mine.some(r => r.calculateStatus === 'valid' && r.type > -1 && r.sortedIdx == null)
  const invalidRows = mine
    .filter(r => r.calculateStatus === 'invalid')
    .map(r => ({ sourceRow: r.sourceRow, message: r.calculateMessage, documentNumber: r.documentNumber }))
  const openingBalanceRows = mine
    .filter(r => r.calculateStatus === 'opening_balance')
    .map(r => ({ sourceRow: r.sourceRow, message: r.calculateMessage, documentNumber: r.documentNumber }))

  const validRows = mine
    .filter((r): r is PipelineRow & { sortedIdx: number } => r.calculateStatus === 'valid' && r.type > -1 && r.sortedIdx != null)
    .sort((a, b) => a.sortedIdx - b.sortedIdx)

  const groupMap = new Map<string, PipelineRow[]>()
  for (const r of validRows) {
    const k = `${r.branch}\0${r.seasonalCode}`
    if (!groupMap.has(k)) groupMap.set(k, [])
    groupMap.get(k)!.push(r)
  }
  const groups: TraceGroup[] = [...groupMap.entries()].map(([k, gr]) => {
    const sep = k.indexOf('\0')
    return { branch: k.slice(0, sep), seasonalCode: k.slice(sep + 1), steps: replayGroup(gr) }
  })
  return { customerCode, groups, invalidRows, openingBalanceRows, incomplete }
}
