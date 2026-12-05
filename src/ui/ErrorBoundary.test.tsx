/**
 * ErrorBoundary — renders a Vietnamese message when a child throws (Warning 2).
 * Tests that bad meta from D1 cannot crash the whole dashboard without user feedback.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ErrorBoundary } from './ErrorBoundary'

function Bomb({ shouldThrow }: { shouldThrow: boolean }) {
  if (shouldThrow) throw new Error('simulated render crash')
  return <div>OK</div>
}

// Suppress React's error boundary console.error spam in tests
beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}) })

describe('ErrorBoundary — W2: error boundary shows Vietnamese message on crash', () => {
  it('renders children normally when no error', () => {
    render(<ErrorBoundary><Bomb shouldThrow={false} /></ErrorBoundary>)
    expect(screen.getByText('OK')).toBeTruthy()
  })

  it('shows Vietnamese error message when child throws', () => {
    render(<ErrorBoundary><Bomb shouldThrow={true} /></ErrorBoundary>)
    expect(screen.getByText(/Đã xảy ra lỗi không mong muốn/)).toBeTruthy()
  })

  it('error message mentions tải lại trang (reload page)', () => {
    render(<ErrorBoundary><Bomb shouldThrow={true} /></ErrorBoundary>)
    expect(screen.getByText(/tải lại trang/)).toBeTruthy()
  })
})
