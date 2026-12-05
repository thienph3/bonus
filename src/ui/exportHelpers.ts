/**
 * exportHelpers — convert stored OpenRunResult back to PipelineResult for preview.
 * No customer data is ever logged here (plan.md W5).
 * Export itself is now done in the Web Worker (see src/worker/pipeline.worker.ts).
 * Only type-only imports from core/pipeline and excel/write — this file is safe to
 * import in the UI without pulling in write-excel-file (guard: tests/main-thread.test.ts).
 */
import type { PipelineRow, PipelineResult, MatchingDetail } from '../core/pipeline'
import type { OpenRunResult, RunMeta } from '../api/client'
import type { Merge, BonusRate } from '../core/types'

/** Extended meta with optional Group-3 fields (backward compatible with old saved runs). */
export interface ExtRunMeta extends RunMeta { merges?: Merge[]; rates?: BonusRate[] }

// Max string length matches excel/limits.ts MAX_CELL_TEXT (1 000 chars).
const MAX_STR = 1000
const MERGE_FIELDS = new Set(['seasonalCode', 'salesMethod', 'branch'])

/** Validate and sanitise rates from D1 meta (untrusted). Drops invalid entries, caps at 500. */
export function parseRates(raw: unknown): BonusRate[] {
  if (!Array.isArray(raw)) return []
  return (raw as unknown[]).slice(0, 500).flatMap((r): BonusRate[] => {
    if (!r || typeof r !== 'object') return []
    const x = r as Record<string, unknown>
    const sc = typeof x.seasonalCode === 'string' && x.seasonalCode.length <= MAX_STR ? x.seasonalCode : null
    const sm = typeof x.salesMethod === 'string' && x.salesMethod.length <= MAX_STR ? x.salesMethod : null
    const ok = (n: unknown): n is number => typeof n === 'number' && isFinite(n) && n >= 0 && n <= 100
    if (sc === null || sm === null || !ok(x.rate1) || !ok(x.rate2) || !ok(x.rate3)) return []
    return [{ seasonalCode: sc, salesMethod: sm, rate1: x.rate1, rate2: x.rate2, rate3: x.rate3 }]
  })
}

/** Validate and sanitise merges from D1 meta (untrusted). Drops invalid entries, caps at 150. */
export function parseMerges(raw: unknown): Merge[] {
  if (!Array.isArray(raw)) return []
  return (raw as unknown[]).slice(0, 150).flatMap((m): Merge[] => {
    if (!m || typeof m !== 'object') return []
    const x = m as Record<string, unknown>
    if (!MERGE_FIELDS.has(x.field as string)) return []
    if (!Array.isArray(x.from)) return []
    const from = (x.from as unknown[]).filter((v): v is string => typeof v === 'string' && v.length <= MAX_STR).slice(0, 50)
    const to = typeof x.to === 'string' && x.to.length <= MAX_STR ? x.to : null
    if (!from.length || to === null) return []
    return [{ field: x.field as 'seasonalCode' | 'salesMethod' | 'branch', from, to }]
  })
}

/** Reconstruct a PipelineResult from a stored OpenRunResult (meta chunk holds the rich data). */
export function reconstructResult(data: OpenRunResult): PipelineResult {
  const m = data.meta as ExtRunMeta
  const totals = m.totals as PipelineResult['totals'] | undefined
  const warnings = m.warnings as PipelineResult['warnings'] | undefined
  const rates = parseRates(m.rates)
  return {
    rows: data.results as PipelineRow[],
    matchingDetails: data.matching as MatchingDetail[],
    totals: totals ?? { totalBonus: 0, pushed: 0, consumed: 0, remaining: 0, recon: true },
    warnings: warnings ?? { invalid: 0, openingBalance: 0, invalidReasons: [], duplicateDocNumbers: 0, duplicateDocs: [], skipped: { main: 0, levels: 0 } },
    summary: (m.summaryRows ?? []) as PipelineResult['summary'],
    validationMessage: m.validationMessage ?? '',
    rates: rates.length ? rates : undefined,
  }
}

/** Extract merges from meta (Group 3 onwards; undefined for old runs). */
export function extractMerges(data: OpenRunResult): Merge[] | undefined {
  const m = data.meta as ExtRunMeta
  const merges = parseMerges(m.merges)
  return merges.length ? merges : undefined
}
