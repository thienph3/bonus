/**
 * Typed message contract between the main thread and the pipeline Web Worker.
 * No customer data is ever included in error messages (plan.md "Security controls W5").
 *
 * main → worker: RunMessage | ExportMessage
 * worker → main: ProgressMessage | DoneMessage | ErrorMessage | ExportDoneMessage | ExportErrorMessage
 */
import type { PipelineResult, PipelineRow, MatchingDetail } from '../core/pipeline'

/** Sent by the main thread to start a pipeline run. The ArrayBuffer is transferred. */
export interface RunMessage {
  type: 'run'
  bytes: ArrayBuffer
  fileName: string
}

/** Sent by the main thread to build the export workbook in the worker. */
export interface ExportMessage {
  type: 'export'
  rows: PipelineRow[]
  matchingDetails: MatchingDetail[]
  period: string
}

/** Progress update sent during pipeline execution. */
export interface ProgressMessage {
  type: 'progress'
  step: number
  message: string
}

/** Sent when the pipeline completes successfully. The result is serialisable (no functions). */
export interface DoneMessage {
  type: 'done'
  result: PipelineResult
}

/**
 * Sent when the export workbook is built. The ArrayBuffer is transferred to the main thread.
 */
export interface ExportDoneMessage {
  type: 'export_done'
  bytes: ArrayBuffer
  period: string
}

/** Sent on export build failure. No customer data in message (W5). */
export interface ExportErrorMessage {
  type: 'export_error'
  message: string
}

/**
 * Sent on any pipeline error.
 * `code` identifies the error type (e.g. 'parse_error', 'limit_error', 'unknown').
 * `message` is a generic user-visible text with NO cell content (W5).
 */
export interface ErrorMessage {
  type: 'error'
  code: string
  message: string
}

export type WorkerInMessage  = RunMessage | ExportMessage
export type WorkerOutMessage = ProgressMessage | DoneMessage | ErrorMessage | ExportDoneMessage | ExportErrorMessage
