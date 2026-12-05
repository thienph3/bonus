/**
 * buildCustomerRows — aggregate PipelineRows into per-customer summaries.
 * Collects unique non-empty branch and seasonalCode values for filter support.
 */
import type { PipelineRow } from '../../core/pipeline'

export interface CustomerRow {
  code: string; name: string; records: number
  bonus1: number; bonus2: number; bonus3: number; totalBonus: number
  branches: string[]; seasonalCodes: string[]
}

export function buildCustomerRows(rows: PipelineRow[]): CustomerRow[] {
  const map = new Map<string, { row: CustomerRow; branchSet: Set<string>; scSet: Set<string> }>()
  for (const r of rows) {
    let entry = map.get(r.customerCode)
    if (!entry) {
      const row: CustomerRow = { code: r.customerCode, name: r.customerName ?? '', records: 0, bonus1: 0, bonus2: 0, bonus3: 0, totalBonus: 0, branches: [], seasonalCodes: [] }
      entry = { row, branchSet: new Set(), scSet: new Set() }
      map.set(r.customerCode, entry)
    }
    entry.row.records++
    entry.row.bonus1 += r.bonus1
    entry.row.bonus2 += r.bonus2
    entry.row.bonus3 += r.bonus3
    entry.row.totalBonus += r.bonus1 + r.bonus2 + r.bonus3
    if (r.branch) entry.branchSet.add(r.branch)
    if (r.seasonalCode) entry.scSet.add(r.seasonalCode)
  }
  for (const { row, branchSet, scSet } of map.values()) {
    row.branches = [...branchSet]
    row.seasonalCodes = [...scSet]
  }
  return [...map.values()].map(e => e.row)
}
