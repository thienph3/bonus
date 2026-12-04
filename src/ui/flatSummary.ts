/**
 * flatSummary — compute a flat RunSummary from a PipelineResult.
 * Extracted from Dashboard.tsx so roundtrip tests can share the same formula.
 */
import type { PipelineResult } from '../core/pipeline'
import type { RunSummary } from '../api/types'

export function flatSummary(r: PipelineResult): RunSummary {
  const s = r.summary
  return {
    rows: r.rows.length,
    customers: new Set(r.rows.map(x => x.customerCode)).size,
    totalBonus: r.totals.totalBonus,
    bonus1: s.reduce((a, x) => a + x.bonus1, 0),
    bonus2: s.reduce((a, x) => a + x.bonus2, 0),
    bonus3: s.reduce((a, x) => a + x.bonus3, 0),
    pushed: r.totals.pushed,
    consumed: r.totals.consumed,
    remaining: r.totals.remaining,
  }
}
