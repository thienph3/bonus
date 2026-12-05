/**
 * StorageBanner — demo warning and D1 storage notice.
 * Renders two banners:
 * 1. Demo notice: recommend sample data until Access/MFA is added.
 * 2. Storage notice: data stored and encrypted at rest by Cloudflare D1; 7-day point-in-time copies.
 */
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'

export default function StorageBanner() {
  return (
    <Box sx={{ p: 2, display: 'flex', flexDirection: 'column', gap: 1 }}>
      <Alert severity="warning">
        Bản demo: nên dùng dữ liệu mẫu cho đến khi bật Cloudflare Access hoặc MFA.
      </Alert>
      <Alert severity="info" data-testid="storage-banner">
        Lịch sử lưu trong Cloudflare D1. Cloudflare mã hóa dữ liệu khi lưu trữ; ứng dụng không mã hóa thêm.
        Bản sao point-in-time 7 ngày.
      </Alert>
    </Box>
  )
}
