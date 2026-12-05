/**
 * Pipeline Web Worker — two-step protocol: parse then calculate.
 * parse: readWorkbook + profileData → posts 'parsed' (overview) | 'error'
 * calculate: runPipeline on stored ImportData → posts 'done' | 'error' (no_data)
 * export: buildExportWorkbook → unchanged.
 * No customer data in error messages (W5).
 */
import { readWorkbook } from '../excel/read'
import { runPipeline } from '../core/pipeline'
import { profileData } from '../core/profile'
import { buildExportWorkbook, pipelineRowToExport } from '../excel/write'
import type { WorkerInMessage, WorkerOutMessage } from './messages'
import type { ImportData } from '../core/types'
import { LimitError } from '../excel/limits'
import { limitMessage } from '../excel/limitMessage'

function post(msg: WorkerOutMessage): void {
  self.postMessage(msg)
}

let storedData: ImportData | null = null

self.onmessage = async (evt: MessageEvent<WorkerInMessage>) => {
  const msg = evt.data

  if (msg.type === 'parse') {
    storedData = null
    try {
      const bytes = new Uint8Array(msg.bytes)
      const data = await readWorkbook(bytes, msg.fileName)
      storedData = data
      const overview = profileData(data)
      post({ type: 'parsed', overview })
    } catch (err) {
      const code = err instanceof LimitError ? 'limit_error' : 'parse_error'
      const message =
        err instanceof LimitError
          ? limitMessage(err, msg.bytes.byteLength)
          : 'Không đọc được tệp Excel. Kiểm tra định dạng và thử lại.'
      post({ type: 'error', code, message })
    }
    return
  }

  if (msg.type === 'calculate') {
    if (!storedData) {
      post({ type: 'error', code: 'no_data', message: 'Chưa có dữ liệu. Hãy chọn file trước.' })
      return
    }
    try {
      const result = runPipeline(storedData, (step, message) => {
        post({ type: 'progress', step, message })
      })
      post({ type: 'done', result })
    } catch {
      post({ type: 'error', code: 'unknown', message: 'Lỗi không xác định khi tính toán.' })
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
