/**
 * useRuns — manages the saved runs list (load, open, delete, delete-all).
 * Surfaces API errors as Vietnamese messages; UnauthorizedError → onUnauthorized.
 * Keeps callbacks in a ref so loadRuns is stable (empty deps) and the effect
 * in Dashboard.tsx fires only once — no infinite listRuns loop.
 */
import { useState, useCallback, useRef } from 'react'
import { listRuns, openRun, deleteRun, deleteAll, UnauthorizedError, ApiError } from '../../api/client'
import type { RunInfo } from '../../api/types'
import type { OpenRunResult } from '../../api/client'

export interface RunsCallbacks {
  onUnauthorized: () => void
  onError: (msg: string) => void
  onOpenResult: (data: OpenRunResult) => void
}

function apiMsg(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 413 || err.status === 409) return 'Dữ liệu vượt giới hạn lưu trữ'
    if (err.status === 503) return 'Máy chủ chưa được cấu hình'
  }
  return 'Không thực hiện được, thử lại'
}

export function useRuns(cb: RunsCallbacks) {
  const [runs, setRuns] = useState<RunInfo[]>([])
  // Keep cb in a ref so the callbacks below have no dependency on it;
  // loadRuns stays the same reference across renders → effect fires only once.
  const cbRef = useRef(cb)
  cbRef.current = cb

  const loadRuns = useCallback(async () => {
    try {
      setRuns(await listRuns())
    } catch (err) {
      if (err instanceof UnauthorizedError) cbRef.current.onUnauthorized()
      else cbRef.current.onError(apiMsg(err))
    }
  }, []) // empty deps: cbRef is a stable ref; loadRuns never changes identity

  const handleOpen = useCallback(async (id: string) => {
    try {
      const data = await openRun(id)
      cbRef.current.onOpenResult(data)
    } catch (err) {
      if (err instanceof UnauthorizedError) { cbRef.current.onUnauthorized(); return }
      cbRef.current.onError(apiMsg(err))
    }
  }, [])

  const handleDelete = useCallback(async (id: string) => {
    try {
      await deleteRun(id)
      setRuns(r => r.filter(x => x.id !== id))
    } catch (err) {
      if (err instanceof UnauthorizedError) { cbRef.current.onUnauthorized(); return }
      cbRef.current.onError(apiMsg(err))
    }
  }, [])

  const handleDeleteAll = useCallback(async () => {
    try {
      await deleteAll()
      setRuns([])
    } catch (err) {
      if (err instanceof UnauthorizedError) { cbRef.current.onUnauthorized(); return }
      cbRef.current.onError(apiMsg(err))
    }
  }, [])

  return { runs, loadRuns, handleOpen, handleDelete, handleDeleteAll }
}
