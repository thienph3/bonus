/** Shared API types — imported by worker/runs*.ts (type-only) and src/api/client.ts. */

export type RunChunkKind = 'results' | 'matching' | 'meta'

/** Flat numeric summary stored with each run and returned by list/get. */
export interface RunSummary {
  rows: number
  customers: number
  totalBonus: number
  bonus1: number
  bonus2: number
  bonus3: number
  pushed: number
  consumed: number
  remaining: number
}

/** Run descriptor returned by GET /api/runs and GET /api/runs/:id. */
export interface RunInfo {
  id: string
  name: string
  period: string
  /** epoch milliseconds */
  createdAt: number
  summary: RunSummary
  chunks: Record<RunChunkKind, number>
}

/**
 * One-chunk meta payload: gzip JSON of a single RunMeta object (wrapped in an array
 * via encodeChunks([meta]) so the standard chunk codec is reused).
 * Fields are kept generic so the UI agent can narrow the types.
 */
export interface RunMeta {
  warnings: unknown
  summaryRows: unknown[]
  validationMessage: string
  totals: unknown
}
