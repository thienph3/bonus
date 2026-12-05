/**
 * useWorker — manages the pipeline Web Worker lifecycle.
 * Two-step API: startParse(file) then startCalculate(merges?) with onParsed/onDone callbacks.
 * startRemerge applies confirmed merges and re-profiles without leaving overview state.
 * startExportIssues builds CKTT_can_sua.xlsx.
 * Worker is created lazily (getOrCreate) for export, so exporting a saved run works.
 */
import { useRef, useCallback, useEffect } from 'react'
import type { PipelineResult } from '../../core/pipeline'
import type { ParseMessage, CalculateMessage, ExportMessage, RemergeMessage, ExportIssuesMessage, WorkerOutMessage } from '../../worker/messages'
import type { DataProfile } from '../../core/profile'
import type { Merge } from '../../core/types'
import { exportFileName } from '../../excel/fileName'
import type { PreviewData } from '../types'

export interface WorkerCallbacks {
  onProgress: (step: number, message: string) => void
  onParsed: (overview: DataProfile) => void
  onDone: (result: PipelineResult) => void
  onError: (message: string) => void
  onExportDone: () => void
  onExportError: (message: string) => void
  onIssuesDone?: () => void
  onIssuesError?: (message: string) => void
}

function triggerDownload(bytes: ArrayBuffer, period: string): void {
  const blob = new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = exportFileName(period)
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 100)
}

function triggerIssuesDownload(bytes: ArrayBuffer): void {
  const blob = new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = 'CKTT_can_sua.xlsx'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 100)
}

/**
 * Derive export period as YYYY-MM from the pipeline rows.
 * Uses the latest documentDate (epoch-day integer) among all rows.
 * Falls back to the current UTC month if no row has a positive documentDate.
 * Exported for unit testing.
 */
export function deriveExportPeriod(data: PreviewData): string {
  if (data.period) return data.period
  let maxDay = 0
  for (const r of data.result.rows) {
    if (r.documentDate != null && r.documentDate > maxDay) maxDay = r.documentDate
  }
  if (maxDay > 0) {
    const ms = maxDay * 86_400_000
    const d = new Date(ms)
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
  }
  const now = new Date()
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`
}

const WORKER_ERROR_MSG = 'Lỗi không xác định. Kiểm tra lại tệp và thử lại.'

export function useWorker(cb: WorkerCallbacks) {
  const workerRef = useRef<Worker | null>(null)
  const cbRef = useRef(cb)
  cbRef.current = cb

  useEffect(() => () => { workerRef.current?.terminate() }, [])

  const getOrCreate = useCallback((): Worker => {
    if (workerRef.current) return workerRef.current
    const w = new Worker(new URL('../../worker/pipeline.worker.ts', import.meta.url), { type: 'module' })
    w.onmessage = (evt: MessageEvent<WorkerOutMessage>) => {
      const msg = evt.data
      if (msg.type === 'progress') cbRef.current.onProgress(msg.step, msg.message)
      else if (msg.type === 'parsed') cbRef.current.onParsed(msg.overview)
      else if (msg.type === 'done') cbRef.current.onDone(msg.result)
      else if (msg.type === 'error') cbRef.current.onError(msg.message.slice(0, 200))
      else if (msg.type === 'export_done') { triggerDownload(msg.bytes, msg.period); cbRef.current.onExportDone() }
      else if (msg.type === 'export_error') cbRef.current.onExportError(msg.message)
      else if (msg.type === 'issues_done') { triggerIssuesDownload(msg.bytes); cbRef.current.onIssuesDone?.() }
      else if (msg.type === 'issues_error') cbRef.current.onIssuesError?.(msg.message)
    }
    w.onerror = () => { workerRef.current = null; cbRef.current.onError(WORKER_ERROR_MSG) }
    w.onmessageerror = () => { workerRef.current = null; cbRef.current.onError(WORKER_ERROR_MSG) }
    workerRef.current = w
    return w
  }, [])

  const startParse = useCallback(async (file: File) => {
    workerRef.current?.terminate()
    workerRef.current = null
    let bytes: ArrayBuffer
    try {
      bytes = await file.arrayBuffer()
    } catch {
      cbRef.current.onError('Không đọc được tệp. Kiểm tra lại tệp và thử lại.')
      return
    }
    const w = getOrCreate()
    w.postMessage({ type: 'parse', bytes, fileName: file.name } as ParseMessage, [bytes])
  }, [getOrCreate])

  const startCalculate = useCallback((merges?: Merge[]) => {
    const w = getOrCreate()
    w.postMessage({ type: 'calculate', merges: merges?.length ? merges : undefined } as CalculateMessage)
  }, [getOrCreate])

  const startRemerge = useCallback((merges: Merge[]) => {
    const w = getOrCreate()
    w.postMessage({ type: 'remerge', merges } as RemergeMessage)
  }, [getOrCreate])

  const startExportIssues = useCallback(() => {
    const w = getOrCreate()
    w.postMessage({ type: 'export_issues' } as ExportIssuesMessage)
  }, [getOrCreate])

  const startExport = useCallback((data: PreviewData) => {
    const w = getOrCreate()
    const msg: ExportMessage = {
      type: 'export',
      rows: data.result.rows,
      matchingDetails: data.result.matchingDetails,
      period: deriveExportPeriod(data),
      merges: data.merges?.length ? data.merges : undefined,
      rates: data.result.rates?.length ? data.result.rates : undefined,
    }
    w.postMessage(msg)
  }, [getOrCreate])

  return { startParse, startCalculate, startRemerge, startExportIssues, startExport }
}
