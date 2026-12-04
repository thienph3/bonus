/**
 * useRuns hook tests:
 * - loadRuns is stable across re-renders (proves infinite-loop fix).
 * - non-401 errors surface as Vietnamese message.
 * - 401 errors call onUnauthorized.
 */
import { renderHook, act } from '@testing-library/react'
import { vi, describe, it, expect, beforeEach } from 'vitest'
import { useRuns, type RunsCallbacks } from './useRuns'

vi.mock('../../api/client', () => ({
  listRuns: vi.fn(),
  openRun: vi.fn(),
  deleteRun: vi.fn(),
  deleteAll: vi.fn(),
  UnauthorizedError: class UnauthorizedError extends Error {
    constructor() { super('Unauthorized') }
  },
  ApiError: class ApiError extends Error {
    status: number; code: string
    constructor(status: number, code: string) { super(`HTTP ${status}: ${code}`); this.status = status; this.code = code }
  },
}))

import * as client from '../../api/client'

function mkCb(): RunsCallbacks {
  return { onUnauthorized: vi.fn(), onError: vi.fn(), onOpenResult: vi.fn() }
}

describe('useRuns', () => {
  beforeEach(() => { vi.clearAllMocks() })

  it('loadRuns is stable across re-renders — no infinite listRuns loop', () => {
    // Each call to useRuns creates a NEW callback object (like Dashboard does on every render).
    // With cbRef fix, loadRuns must keep the same function reference regardless.
    const { result, rerender } = renderHook(() => useRuns(mkCb()))
    const ref1 = result.current.loadRuns
    rerender()
    rerender()
    const ref2 = result.current.loadRuns
    expect(ref1).toBe(ref2)
  })

  it('listRuns mockImplementation(async () => []) → called once', async () => {
    vi.mocked(client.listRuns).mockImplementation(async () => [])
    const { result } = renderHook(() => useRuns(mkCb()))
    await act(async () => { await result.current.loadRuns() })
    expect(vi.mocked(client.listRuns)).toHaveBeenCalledTimes(1)
  })

  it('non-401 error from loadRuns shows Vietnamese message', async () => {
    const ApiErr = client.ApiError as new (s: number, c: string) => Error & { status: number }
    vi.mocked(client.listRuns).mockRejectedValue(new ApiErr(500, 'server_error'))
    const cb = mkCb()
    const { result } = renderHook(() => useRuns(cb))
    await act(async () => { await result.current.loadRuns() })
    expect(cb.onError).toHaveBeenCalledWith('Không thực hiện được, thử lại')
  })

  it('401 error from loadRuns calls onUnauthorized', async () => {
    const UE = client.UnauthorizedError as new () => Error
    vi.mocked(client.listRuns).mockRejectedValue(new UE())
    const cb = mkCb()
    const { result } = renderHook(() => useRuns(cb))
    await act(async () => { await result.current.loadRuns() })
    expect(cb.onUnauthorized).toHaveBeenCalled()
    expect(cb.onError).not.toHaveBeenCalled()
  })
})
