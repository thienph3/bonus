/**
 * Typed message contract between the main thread and the pipeline Web Worker.
 * Two-step protocol: parse → parsed (with DataProfile overview), then calculate → done.
 * No customer data in error messages (plan.md W5).
 *
 * main → worker: ParseMessage | CalculateMessage | RemergeMessage | ExportMessage | ExportIssuesMessage
 * worker → main: ProgressMessage | ParsedMessage | DoneMessage | ErrorMessage | ExportDoneMessage | ExportErrorMessage | IssuesDoneMessage | IssuesErrorMessage
 */
import type { PipelineResult, PipelineRow, MatchingDetail } from '../core/pipeline'
import type { DataProfile } from '../core/profile'
import type { BonusRate, Merge } from '../core/types'

/** Sent by the main thread to parse the workbook and produce an overview. The ArrayBuffer is transferred. */
export interface ParseMessage { type: 'parse'; bytes: ArrayBuffer; fileName: string }

/** Sent by the main thread to run the pipeline on the previously parsed data. */
export interface CalculateMessage { type: 'calculate'; merges?: Merge[] }

/**
 * Sent by the main thread to apply confirmed merges and recompute the overview (profile) only.
 * The worker re-profiles the merged data and posts a 'parsed' reply.
 */
export interface RemergeMessage { type: 'remerge'; merges: Merge[] }

/** Sent by the main thread to build the export workbook in the worker. */
export interface ExportMessage {
  type: 'export'; rows: PipelineRow[]; matchingDetails: MatchingDetail[]; period: string
  rates?: BonusRate[]; merges?: Merge[]
}

/** Sent by the main thread to build and export the issues list workbook. */
export interface ExportIssuesMessage { type: 'export_issues' }

/** Progress update sent during pipeline execution. */
export interface ProgressMessage { type: 'progress'; step: number; message: string }

/** Sent when parsing completes. Contains the data overview; parsed data stays in the worker. */
export interface ParsedMessage { type: 'parsed'; overview: DataProfile }

/** Sent when the pipeline completes successfully. The result is serialisable (no functions). */
export interface DoneMessage { type: 'done'; result: PipelineResult }

/** Sent when the export workbook is built. The ArrayBuffer is transferred to the main thread. */
export interface ExportDoneMessage { type: 'export_done'; bytes: ArrayBuffer; period: string }

/** Sent on export build failure. No customer data in message (W5). */
export interface ExportErrorMessage { type: 'export_error'; message: string }

/** Sent when the issues workbook is built. The ArrayBuffer is transferred. */
export interface IssuesDoneMessage { type: 'issues_done'; bytes: ArrayBuffer }

/** Sent on issues export failure. */
export interface IssuesErrorMessage { type: 'issues_error'; message: string }

/** Sent on any pipeline error. */
export interface ErrorMessage { type: 'error'; code: string; message: string }

export type WorkerInMessage  = ParseMessage | CalculateMessage | RemergeMessage | ExportMessage | ExportIssuesMessage
export type WorkerOutMessage = ProgressMessage | ParsedMessage | DoneMessage | ErrorMessage | ExportDoneMessage | ExportErrorMessage | IssuesDoneMessage | IssuesErrorMessage
