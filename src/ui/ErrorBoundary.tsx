/**
 * ErrorBoundary — catches render errors in child components and shows a Vietnamese message.
 * React class component required because hooks cannot catch render errors.
 * See security-review.md Warning 2 (meta.rates/merges crash on bad shape from D1).
 */
import { Component, type ReactNode } from 'react'
import Box from '@mui/material/Box'
import Alert from '@mui/material/Alert'

interface State { hasError: boolean }

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { hasError: false }
  static getDerivedStateFromError(): State { return { hasError: true } }
  render() {
    if (this.state.hasError) {
      return (
        <Box sx={{ p: 2 }}>
          <Alert severity="error">Đã xảy ra lỗi không mong muốn. Vui lòng tải lại trang hoặc chọn file khác.</Alert>
        </Box>
      )
    }
    return this.props.children
  }
}
