/**
 * useSaveRun — handles the save-run API call, extracted from Dashboard.tsx.
 */
import { useCallback } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import { uploadRun, UnauthorizedError, ApiError } from '../../api/client'
import type { RunMeta } from '../../api/types'
import type { PreviewData } from '../types'
import type { ExtRunMeta } from '../exportHelpers'
import { flatSummary } from '../flatSummary'

interface SaveRunDeps {
  previewData: PreviewData | null
  loadRuns: () => Promise<void>
  onUnauthorized: () => void
  setPreviewData: Dispatch<SetStateAction<PreviewData | null>>
}

export function useSaveRun({ previewData, loadRuns, onUnauthorized, setPreviewData }: SaveRunDeps) {
  return useCallback(async (name: string, period: string) => {
    if (!previewData) return
    const { result } = previewData
    // SHORTCUT: JSON+gzip on main thread blocks ~100–500ms at 32k rows — move to Worker via save/open messages.
    try {
      const extMeta: ExtRunMeta = { warnings: result.warnings, summaryRows: result.summary, validationMessage: result.validationMessage, totals: result.totals, merges: previewData.merges, rates: result.rates }
      const id = await uploadRun({ name, period, results: result.rows, matching: result.matchingDetails, meta: extMeta as RunMeta, summary: flatSummary(result) })
      setPreviewData(pd => pd ? { ...pd, period, runId: id } : null)
      await loadRuns()
    } catch (err) {
      if (err instanceof UnauthorizedError) { onUnauthorized(); return }
      const status = err instanceof ApiError ? err.status : 0
      throw new Error((status === 413 || status === 409) ? 'Dữ liệu vượt giới hạn lưu trữ' : status === 503 ? 'Máy chủ chưa được cấu hình' : 'Không thực hiện được, thử lại')
    }
  }, [previewData, loadRuns, onUnauthorized, setPreviewData])
}
