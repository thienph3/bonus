/**
 * PreviewView — preview state content.
 * Shows summary cards, merge banner (when merges applied), warnings, full customer table,
 * and action buttons. DebugPanel opens for a specific customer when a row is clicked.
 */
import { useState, useMemo } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Alert from '@mui/material/Alert'
import Typography from '@mui/material/Typography'
import SummaryCards from './SummaryCards'
import WarningsPanel from './WarningsPanel'
import DebugPanel from './debug/DebugPanel'
import CustomerTable from './customers/CustomerTable'
import type { PreviewData } from './types'

const vnd = new Intl.NumberFormat('vi-VN')

interface Props {
  data: PreviewData
  onExport: () => void
  onSaveRun: () => void
  onNewFile: () => void
}

export default function PreviewView({ data, onExport, onSaveRun, onNewFile }: Props) {
  const { result } = data
  const { totals } = result
  const [debugCustomer, setDebugCustomer] = useState<string | null>(null)

  const mergeBanner = useMemo(() => {
    const n = data.merges?.reduce((s, m) => s + m.from.length, 0) ?? 0
    return n > 0 ? `Đã gộp ${n} cách viết` : null
  }, [data.merges])

  const getFinalAmount = useMemo(() => {
    const hasFinals = result.summary.some(r => r.finalTotal != null)
    if (!hasFinals) return undefined
    const m = new Map(result.summary.filter(r => r.finalTotal != null).map(r => [r.customerCode, r.finalTotal!]))
    return (code: string) => m.get(code) ?? null
  }, [result.summary])

  return (
    <Box sx={{ p: 2 }}>
      <Typography variant="h6" align="center" gutterBottom>Kết quả tính toán</Typography>
      {mergeBanner && <Alert severity="info" sx={{ mb: 1 }}>{mergeBanner}</Alert>}
      <SummaryCards result={result} />
      <WarningsPanel warnings={result.warnings} />
      <Typography variant="body2" sx={{ mt: 1.5, color: 'text.secondary' }}>
        Tổng thanh toán: {vnd.format(totals.pushed)} · Đã đối trừ thưởng: {vnd.format(totals.consumed)} · Còn lại: {vnd.format(totals.remaining)}
      </Typography>
      <CustomerTable rows={result.rows} onOpenCustomer={setDebugCustomer} getFinalAmount={getFinalAmount} />
      <Box sx={{ display: 'flex', gap: 1.5, mt: 2.5, flexWrap: 'wrap' }}>
        <Button variant="outlined" onClick={onNewFile}>Chọn file khác</Button>
        {!data.runId && <Button variant="outlined" onClick={onSaveRun}>Lưu kỳ</Button>}
        <Button variant="contained" onClick={onExport}>Xuất Excel (Ctrl+E)</Button>
        <DebugPanel rows={result.rows} initialCustomer={debugCustomer} onClose={() => setDebugCustomer(null)} rates={result.rates} />
      </Box>
    </Box>
  )
}
