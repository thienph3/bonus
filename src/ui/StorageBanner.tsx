/**
 * StorageBanner — demo warning and D1 storage notice (plan.md "Security controls W5").
 * Renders two banners:
 * 1. Demo notice: recommend sample data until Access/MFA is added.
 * 2. Storage notice: data stored in D1 (not encrypted), 7-day point-in-time copies.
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
        Lịch sử được lưu trong Cloudflare D1 — ứng dụng không mã hóa dữ liệu.
        Cloudflare lưu bản sao point-in-time trong 7 ngày sau khi xóa.
      </Alert>
    </Box>
  )
}
