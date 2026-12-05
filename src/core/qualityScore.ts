/**
 * computeQualityScore — data-quality indicator for the overview.
 * Red: unmatched (sc, sm) pairs or high mandatory-field empty rate (> 5 %).
 * Yellow: look-alike spellings or any mandatory field empty.
 * Green: no blocking issue.
 * Extracted from profile.ts so the logic is directly testable.
 */

export type QualityScore = 'green' | 'yellow' | 'red'

export interface QualityScoreInput {
  /** Count of (seasonalCode, salesMethod) pairs with no matching level config. */
  pairsWithNoLevel: number
  /** Total main-row count. */
  rowCount: number
  /** Sum of empty counts for documentNumber + paymentPeriod + seasonalCode + salesMethod. */
  criticalEmptyCount: number
  /** True if any look-alike group exists across any text field. */
  hasLookAlikes: boolean
  /** True if any required field has at least one empty row. */
  hasAnyEmpty: boolean
}

export function computeQualityScore(opts: QualityScoreInput): QualityScore {
  if (opts.pairsWithNoLevel > 0 || (opts.rowCount > 0 && opts.criticalEmptyCount / opts.rowCount > 0.05)) return 'red'
  if (opts.hasLookAlikes || opts.hasAnyEmpty) return 'yellow'
  return 'green'
}
