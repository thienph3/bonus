/**
 * useUnsavedGuard tests:
 * - beforeunload added / removed based on isUnsaved
 * - guardAction calls immediately when not unsaved
 * - guardAction opens confirm dialog when unsaved
 * - onConfirm runs the pending action and closes dialog
 * - onCancel closes dialog without running action
 */
import { renderHook, act } from '@testing-library/react'
import { vi, describe, it, expect, afterEach } from 'vitest'
import { useUnsavedGuard } from './useUnsavedGuard'

afterEach(() => { vi.restoreAllMocks() })

describe('beforeunload listener', () => {
  it('adds beforeunload when isUnsaved=true', () => {
    const spy = vi.spyOn(window, 'addEventListener')
    renderHook(() => useUnsavedGuard(true))
    expect(spy.mock.calls.map(c => c[0])).toContain('beforeunload')
  })

  it('does NOT add beforeunload when isUnsaved=false', () => {
    const spy = vi.spyOn(window, 'addEventListener')
    renderHook(() => useUnsavedGuard(false))
    expect(spy.mock.calls.map(c => c[0])).not.toContain('beforeunload')
  })

  it('removes beforeunload when isUnsaved changes to false', () => {
    const spy = vi.spyOn(window, 'removeEventListener')
    const { rerender } = renderHook(({ u }: { u: boolean }) => useUnsavedGuard(u), { initialProps: { u: true } })
    rerender({ u: false })
    expect(spy.mock.calls.map(c => c[0])).toContain('beforeunload')
  })

  it('handler calls e.preventDefault when isUnsaved=true', () => {
    renderHook(() => useUnsavedGuard(true))
    const e = new Event('beforeunload')
    const spy = vi.spyOn(e, 'preventDefault')
    window.dispatchEvent(e)
    expect(spy).toHaveBeenCalled()
    // e.returnValue = '' triggers the native browser dialog in older browsers.
    // jsdom maps returnValue to !defaultPrevented so we just verify prevent was called.
  })
})

describe('guardAction', () => {
  it('calls action immediately when not unsaved', () => {
    const { result } = renderHook(() => useUnsavedGuard(false))
    const action = vi.fn()
    act(() => { result.current.guardAction(action) })
    expect(action).toHaveBeenCalledOnce()
    expect(result.current.dialogProps.open).toBe(false)
  })

  it('opens dialog instead of action when unsaved', () => {
    const { result } = renderHook(() => useUnsavedGuard(true))
    const action = vi.fn()
    act(() => { result.current.guardAction(action) })
    expect(action).not.toHaveBeenCalled()
    expect(result.current.dialogProps.open).toBe(true)
  })

  it('onConfirm: calls pending action and closes dialog', () => {
    const { result } = renderHook(() => useUnsavedGuard(true))
    const action = vi.fn()
    act(() => { result.current.guardAction(action) })
    act(() => { result.current.dialogProps.onConfirm() })
    expect(action).toHaveBeenCalledOnce()
    expect(result.current.dialogProps.open).toBe(false)
  })

  it('onCancel: closes dialog without calling action', () => {
    const { result } = renderHook(() => useUnsavedGuard(true))
    const action = vi.fn()
    act(() => { result.current.guardAction(action) })
    act(() => { result.current.dialogProps.onCancel() })
    expect(action).not.toHaveBeenCalled()
    expect(result.current.dialogProps.open).toBe(false)
  })
})
