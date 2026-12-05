/**
 * Pipeline Web Worker — parse → calculate → export, plus remerge and issues export.
 * parse: readWorkbook + profileData → posts 'parsed' | 'error'
 * calculate: applies optional merges, runs pipeline → posts 'done' | 'error'
 * remerge: applies merges to stored data, recomputes profile → posts 'parsed'
 * export: buildExportWorkbook → posts 'export_done' | 'export_error'
 * export_issues: buildIssueRows + buildIssuesWorkbook → posts 'issues_done' | 'issues_error'
 * No customer data in error messages (W5).
 */
import { readWorkbook } from '../excel/read'
import { runPipeline } from '../core/pipeline'
import { profileData } from '../core/profile'
import { buildExportWorkbook, pipelineRowToExport } from '../excel/write'
import { buildIssuesWorkbook } from '../excel/writeIssues'
import { buildIssueRows } from '../core/issues'
import { applyMerges } from '../core/merge'
import { setState, setMerged, getActiveData, getStoredData, resetState } from './workerState'
import type { WorkerInMessage, WorkerOutMessage } from './messages'
import { LimitError } from '../excel/limits'
import { limitMessage } from '../excel/limitMessage'

function post(msg: WorkerOutMessage): void { self.postMessage(msg) }

self.onmessage = async (evt: MessageEvent<WorkerInMessage>) => {
  const msg = evt.data

  if (msg.type === 'parse') {
    resetState()
    try {
      const bytes = new Uint8Array(msg.bytes)
      const data = await readWorkbook(bytes, msg.fileName)
      setState(data)
      post({ type: 'parsed', overview: profileData(data) })
    } catch (err) {
      const code = err instanceof LimitError ? 'limit_error' : 'parse_error'
      const message = err instanceof LimitError ? limitMessage(err, msg.bytes.byteLength) : 'Không đọc được tệp Excel. Kiểm tra định dạng và thử lại.'
      post({ type: 'error', code, message })
    }
    return
  }

  if (msg.type === 'remerge') {
    if (!getStoredData()) { post({ type: 'error', code: 'no_data', message: 'Chưa có dữ liệu. Hãy chọn file trước.' }); return }
    try {
      const merged = applyMerges(getStoredData()!, msg.merges)
      setMerged(merged)
      post({ type: 'parsed', overview: profileData(merged) })
    } catch { post({ type: 'error', code: 'merge_error', message: 'Không gộp được dữ liệu.' }) }
    return
  }

  if (msg.type === 'calculate') {
    if (!getStoredData()) { post({ type: 'error', code: 'no_data', message: 'Chưa có dữ liệu. Hãy chọn file trước.' }); return }
    try {
      const data = msg.merges?.length ? applyMerges(getStoredData()!, msg.merges) : getStoredData()!
      const result = runPipeline(data, (step, message) => { post({ type: 'progress', step, message }) })
      post({ type: 'done', result })
    } catch { post({ type: 'error', code: 'unknown', message: 'Lỗi không xác định khi tính toán.' }) }
    return
  }

  if (msg.type === 'export') {
    try {
      const exportRows = msg.rows.map(pipelineRowToExport)
      const wb = await buildExportWorkbook(exportRows, msg.matchingDetails, msg.period, { rates: msg.rates, merges: msg.merges })
      const blob = await wb.toBlob()
      const bytes = await blob.arrayBuffer()
      self.postMessage({ type: 'export_done', bytes, period: msg.period } as WorkerOutMessage, { transfer: [bytes] })
    } catch { post({ type: 'export_error', message: 'Không xuất được file Excel. Thử lại.' }) }
    return
  }

  if (msg.type === 'export_issues') {
    if (!getStoredData()) { post({ type: 'issues_error', message: 'Chưa có dữ liệu.' }); return }
    try {
      const issues = buildIssueRows(getActiveData()!)
      const wb = await buildIssuesWorkbook(issues)
      const blob = await wb.toBlob()
      const bytes = await blob.arrayBuffer()
      self.postMessage({ type: 'issues_done', bytes } as WorkerOutMessage, { transfer: [bytes] })
    } catch { post({ type: 'issues_error', message: 'Không xuất được danh sách lỗi.' }) }
  }
}
