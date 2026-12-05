/**
 * useUnsavedGuard — registers a beforeunload listener and provides a confirm
 * dialog while an unsaved result is shown. Returns guardAction to wrap any
 * destructive action (choose another file, logout) so the user is warned first.
 */
import { useState, useEffect, useCallback } from 'react'

export interface UnsavedGuardDialogProps {
  open: boolean
  onConfirm: () => void
  onCancel: () => void
}

export function useUnsavedGuard(isUnsaved: boolean) {
  const [pending, setPending] = useState<(() => unknown) | null>(null)

  // Add / remove beforeunload listener only while an unsaved result is visible.
  useEffect(() => {
    if (!isUnsaved) return
    const handler = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [isUnsaved])

  /** Call action immediately when safe; open confirm dialog when unsaved. */
  const guardAction = useCallback((action: () => unknown) => {
    if (!isUnsaved) { action(); return }
    // Wrap in arrow so React does not treat it as a state-updater function.
    setPending(() => action)
  }, [isUnsaved])

  const dialogProps: UnsavedGuardDialogProps = {
    open: pending !== null,
    onConfirm: () => { const p = pending; setPending(null); p?.() },
    onCancel: () => setPending(null),
  }

  return { guardAction, dialogProps }
}
