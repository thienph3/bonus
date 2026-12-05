/**
 * Shared UI types for the Dashboard state machine.
 * AppState: initial → processing → overview → processing → preview → exported → error
 */
import type { PipelineResult } from '../core/pipeline'

export type AppState = 'initial' | 'processing' | 'overview' | 'preview' | 'exported' | 'error'

/** Data held while in preview state. */
export interface PreviewData {
  result: PipelineResult
  period: string
  runId?: string
}
