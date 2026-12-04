import { dartSort } from './dartSort'

/**
 * Sort valid result rows by the 9-level FIFO sort key.
 * Source: calculate_service.dart _getSortedValidResults, port-spec.md §7.
 */

/** Minimal result-row shape required by sortResults. Dates are epoch-days (integer). */
export interface SortResultRow {
  id: string
  mainDataId: string
  type: 0 | 1
  bonusDecrease: number
  nonBonusDecrease: number
  bonusIncrease: number
  nonBonusIncrease: number
  /** Epoch-day; null falls back to 1900-01-01 in the sort key. */
  paymentDueDate: number | null
  paymentDueDate1: number | null
  paymentDueDate2: number | null
  paymentDueDate3: number | null
}

/** Minimal data-row shape required by sortResults. */
export interface SortDataRow {
  customerCode: string
  branch: string
  seasonalCode: string
  documentNumber: string | null
  documentDate: number | null
}

/**
 * Epoch-day of 1900-01-01 (25 567 days before 1970-01-01 UTC).
 * Null paymentDueDate falls back to this value at sort key level 5.
 */
const NULL_DATE_ED = -25567

function sc(a: string, b: string): number { return a < b ? -1 : a > b ? 1 : 0 }
function nc(a: number, b: number): number { return a - b }

/**
 * Returns a sorted copy of `rows` using the 9-level key from port-spec.md §7:
 *   customerCode ASC → branch ASC → seasonalCode ASC → type ASC →
 *   paymentDueDate ASC (null→1900-01-01) → bonusDecrease DESC →
 *   nonBonusDecrease DESC → bonusIncrease DESC → nonBonusIncrease DESC.
 *
 * Uses `dartSort` (Dart's unstable dual-pivot quicksort), not `Array.prototype.sort`, so rows with equal keys keep the
 * Dart app's order and receive the same bonuses. `rows` must be in import order. `dataMap` must contain an entry for
 * every `r.mainDataId` in `rows`.
 */
export function sortResults(
  rows: SortResultRow[],
  dataMap: Map<string, SortDataRow>,
): SortResultRow[] {
  const out = [...rows]
  dartSort(out, (a, b) => {
    const da = dataMap.get(a.mainDataId)!
    const db = dataMap.get(b.mainDataId)!
    return (
      sc(da.customerCode, db.customerCode) ||
      sc(da.branch, db.branch) ||
      sc(da.seasonalCode, db.seasonalCode) ||
      nc(a.type, b.type) ||
      nc(a.paymentDueDate ?? NULL_DATE_ED, b.paymentDueDate ?? NULL_DATE_ED) ||
      nc(b.bonusDecrease, a.bonusDecrease) ||
      nc(b.nonBonusDecrease, a.nonBonusDecrease) ||
      nc(b.bonusIncrease, a.bonusIncrease) ||
      nc(b.nonBonusIncrease, a.nonBonusIncrease)
    )
  })
  return out
}
