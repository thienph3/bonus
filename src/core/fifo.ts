/** FIFO matching engine. Port of calculate_fifo.dart computeFifo, port-spec.md §8. Bugs B1/B2 preserved. */

/** Minimal result-row shape for computeFifo. Only type 0 and 1 rows are passed in. */
export interface FifoResultRow {
  id: string
  mainDataId: string
  type: 0 | 1
  bonusDecrease: number
  nonBonusDecrease: number
  bonusIncrease: number
  nonBonusIncrease: number
  paymentDueDate: number | null
  paymentDueDate1: number | null   // epoch-day tier-1 deadline (increase rows only)
  paymentDueDate2: number | null
  paymentDueDate3: number | null
}

/** Minimal data-row shape for computeFifo, keyed by mainDataId. */
export interface FifoDataRow {
  customerCode: string
  branch: string
  seasonalCode: string
  documentNumber: string | null
  documentDate: number | null   // epoch-day; pushed as the decrease date onto the stack
}

export interface MatchingDetail {
  resultId: string
  increaseDoc: string
  decreaseDoc: string
  decreaseDate: number | null   // epoch-day from the stack item
  amount: number
  tier: 'bonus_1' | 'bonus_2' | 'bonus_3' | 'none'
}

export interface BonusUpdate {
  id: string   // result row id
  b1: number
  b2: number
  b3: number
}

export interface FifoResult {
  totalBonus: number
  totalConsumed: number
  /** Sum of amounts remaining on the last group's stack at end of iteration. */
  totalRemaining: number
  totalPushed: number
  bonusUpdates: BonusUpdate[]
  matchingDetails: MatchingDetail[]
  /** B1: always true — totalPushed === totalConsumed + totalRemaining by construction. */
  recon: boolean
}

export type StackItem = { sub_type: 'bonus' | 'non_bonus'; amount: number; date: number | null; doc: string }
type IncResult = { b1: number; b2: number; b3: number; consumed: number; details: MatchingDetail[] }

/** Returns the bonus tier using epoch-day comparisons. First match wins. */
function getTier(d: number, p1: number | null, p2: number | null, p3: number | null): MatchingDetail['tier'] {
  if (p1 != null && d <= p1) return 'bonus_1'
  if (p2 != null && d <= p2) return 'bonus_2'
  if (p3 != null && d <= p3) return 'bonus_3'
  return 'none'
}

/**
 * Pushes one decrease item onto the stack.
 * Bug B2: when bonusDec > 0, nonBonusDec is silently discarded (not pushed).
 * Returns the pushed amount (for totalPushed accumulation).
 */
function processDecrease(r: FifoResultRow, stack: StackItem[], docNum: string, docDate: number | null): number {
  const pushAmt = r.bonusDecrease > 0 ? r.bonusDecrease : r.nonBonusDecrease
  stack.push({ sub_type: r.bonusDecrease > 0 ? 'bonus' : 'non_bonus', amount: pushAmt, date: docDate, doc: docNum })
  return pushAmt
}

/** Consumes from the stack head, emitting matching details with tier assignments. */
function processIncrease(r: FifoResultRow, stack: StackItem[], docNum: string): IncResult {
  const isBonus = r.bonusIncrease > 0
  let amount = isBonus ? r.bonusIncrease : r.nonBonusIncrease
  let b1 = 0, b2 = 0, b3 = 0, consumed = 0
  const details: MatchingDetail[] = []

  while (amount > 0 && stack.length > 0) {
    const first = stack[0]
    const mi = Math.min(amount, first.amount)
    amount -= mi
    first.amount -= mi
    consumed += mi

    let tier: MatchingDetail['tier'] = 'none'
    if (isBonus && first.sub_type === 'bonus' && first.date != null) {
      tier = getTier(first.date, r.paymentDueDate1, r.paymentDueDate2, r.paymentDueDate3)
      if (tier === 'bonus_1') b1 += mi
      else if (tier === 'bonus_2') b2 += mi
      else if (tier === 'bonus_3') b3 += mi
    }

    details.push({ resultId: r.id, increaseDoc: docNum, decreaseDoc: first.doc, decreaseDate: first.date, amount: mi, tier })
    if (first.amount <= 0) stack.shift()
  }

  return { b1, b2, b3, consumed, details }
}

/**
 * FIFO matching across a sorted result set.
 * Groups rows by (customerCode, branch, seasonalCode) using a Map (insertion order = sort order).
 * Stack resets per group. Rows with empty documentNumber are skipped (port-spec.md §8.3).
 */
export function computeFifo(rows: FifoResultRow[], dataMap: Map<string, FifoDataRow>): FifoResult {
  const groups = new Map<string, Array<[FifoResultRow, FifoDataRow]>>()
  for (const r of rows) {
    const d = dataMap.get(r.mainDataId)!
    const k = `${d.customerCode}|${d.branch}|${d.seasonalCode}`
    if (!groups.has(k)) groups.set(k, [])
    groups.get(k)!.push([r, d])
  }

  let totalBonus = 0, totalConsumed = 0, totalPushed = 0
  const bonusUpdates: BonusUpdate[] = [], matchingDetails: MatchingDetail[] = []
  let lastStack: StackItem[] = []

  for (const pairs of groups.values()) {
    const stack: StackItem[] = []
    for (const [r, d] of pairs) {
      if (!d.documentNumber) continue
      if (r.type === 0) {
        totalPushed += processDecrease(r, stack, d.documentNumber, d.documentDate)
        bonusUpdates.push({ id: r.id, b1: 0, b2: 0, b3: 0 })
      } else {
        const { b1, b2, b3, consumed, details } = processIncrease(r, stack, d.documentNumber)
        totalConsumed += consumed
        totalBonus += b1 + b2 + b3
        matchingDetails.push(...details)
        bonusUpdates.push({ id: r.id, b1, b2, b3 })
      }
    }
    lastStack = stack
  }

  const totalRemaining = lastStack.reduce((s, it) => s + it.amount, 0)
  return {
    totalBonus, totalConsumed, totalRemaining, totalPushed,
    bonusUpdates, matchingDetails,
    recon: totalPushed === totalConsumed + totalRemaining,
  }
}
