/**
 * Pipeline Web Worker — runs readWorkbook + runPipeline and buildExportWorkbook off the main thread.
 * Receives RunMessage or ExportMessage; posts progress/done/error/export_done/export_error.
 * No customer data appears in error messages (plan.md W5).
 */
import { readWorkbook } from '../excel/read'
import { runPipeline } from '../core/pipeline'
import { buildExportWorkbook, pipelineRowToExport } from '../excel/write'
import type { WorkerInMessage, WorkerOutMessage } from './messages'
import { LimitError } from '../excel/limits'

function post(msg: WorkerOutMessage): void {
  self.postMessage(msg)
}

self.onmessage = async (evt: MessageEvent<WorkerInMessage>) => {
  const msg = evt.data

  if (msg.type === 'run') {
    try {
      const bytes = new Uint8Array(msg.bytes)
      const data = await readWorkbook(bytes, msg.fileName)
      const result = runPipeline(data, (step, message) => {
        post({ type: 'progress', step, message })
      })
      post({ type: 'done', result })
    } catch (err) {
      const code = err instanceof LimitError ? 'limit_error' : 'parse_error'
      const message =
        err instanceof LimitError
          ? `Lỗi giới hạn tệp: ${err.code}`
          : 'Không đọc được tệp Excel. Kiểm tra định dạng và thử lại.'
      post({ type: 'error', code, message })
    }
    return
  }

  if (msg.type === 'export') {
    try {
      const exportRows = msg.rows.map(pipelineRowToExport)
      const wb = await buildExportWorkbook(exportRows, msg.matchingDetails, msg.period)
      const blob = await wb.toBlob()
      const bytes = await blob.arrayBuffer()
      self.postMessage({ type: 'export_done', bytes, period: msg.period } as WorkerOutMessage, { transfer: [bytes] })
    } catch {
      post({ type: 'export_error', message: 'Không xuất được file Excel. Thử lại.' })
    }
  }
}
