/**
 * exportHelpers — convert stored OpenRunResult back to PipelineResult for preview.
 * No customer data is ever logged here (plan.md W5).
 * Export itself is now done in the Web Worker (see src/worker/pipeline.worker.ts).
 * Only type-only imports from core/pipeline and excel/write — this file is safe to
 * import in the UI without pulling in write-excel-file (guard: tests/main-thread.test.ts).
 */
import type { PipelineRow, PipelineResult, MatchingDetail } from '../core/pipeline'
import type { OpenRunResult, RunMeta } from '../api/client'

/** Reconstruct a PipelineResult from a stored OpenRunResult (meta chunk holds the rich data). */
export function reconstructResult(data: OpenRunResult): PipelineResult {
  const m = data.meta as RunMeta
  const totals = m.totals as PipelineResult['totals'] | undefined
  const warnings = m.warnings as PipelineResult['warnings'] | undefined
  return {
    rows: data.results as PipelineRow[],
    matchingDetails: data.matching as MatchingDetail[],
    totals: totals ?? { totalBonus: 0, pushed: 0, consumed: 0, remaining: 0, recon: true },
    warnings: warnings ?? { invalid: 0, openingBalance: 0, invalidReasons: [], duplicateDocNumbers: 0, duplicateDocs: [], skipped: { main: 0, levels: 0 } },
    summary: (m.summaryRows ?? []) as PipelineResult['summary'],
    validationMessage: m.validationMessage ?? '',
  }
}
