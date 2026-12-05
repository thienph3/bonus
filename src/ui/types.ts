/**
 * Shared UI types for the Dashboard state machine.
 * AppState: initial → processing → overview → processing → preview → exported → error
 */
import type { PipelineResult } from '../core/pipeline'
import type { Merge } from '../core/types'

export type AppState = 'initial' | 'processing' | 'overview' | 'preview' | 'exported' | 'error' | 'runs'

/** Data held while in preview state. */
export interface PreviewData {
  result: PipelineResult
  period: string
  runId?: string
  /** Confirmed merges applied before this calculation — persisted in meta. */
  merges?: Merge[]
}
