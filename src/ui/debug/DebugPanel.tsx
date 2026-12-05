/**
 * DebugPanel — full-width dialog for per-customer trace debug.
 * Customer search via MUI Autocomplete (code + name), limited to 100 options.
 * Calls traceCustomer on the main thread.
 * Shows incomplete message when rows lack sortedIdx.
 */
import { useState, useMemo, useEffect } from 'react'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogTitle from '@mui/material/DialogTitle'
import DialogContent from '@mui/material/DialogContent'
import DialogActions from '@mui/material/DialogActions'
import Autocomplete, { createFilterOptions } from '@mui/material/Autocomplete'
import TextField from '@mui/material/TextField'
import Alert from '@mui/material/Alert'
import type { PipelineRow } from '../../core/pipeline'
import { traceCustomer } from '../../core/trace'
import type { CustomerTrace } from '../../core/trace'
import TraceBody from './TraceBody'
import type { BonusRate } from '../../core/types'

interface CustomerOption { code: string; name: string; label: string }

function buildOptions(rows: PipelineRow[]): CustomerOption[] {
  const seen = new Map<string, string | null>()
  for (const r of rows) {
    if (!seen.has(r.customerCode)) seen.set(r.customerCode, r.customerName)
  }
  return [...seen.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([code, name]) => ({ code, name: name ?? '', label: name ? `${code} — ${name}` : code }))
}


const filterOptions = createFilterOptions<CustomerOption>({ limit: 100 })

interface Props {
  rows: PipelineRow[]
  /** Open the dialog pre-selecting this customer code (from CustomerTable row click). */
  initialCustomer?: string | null
  /** Called when dialog closes after external open (clears the caller's state). */
  onClose?: () => void
  /** Rate table from PipelineResult — used to show percentages in the trace view. */
  rates?: BonusRate[]
}

export default function DebugPanel({ rows, initialCustomer, onClose, rates }: Props) {
  const [open, setOpen] = useState(false)
  const [selected, setSelected] = useState<CustomerOption | null>(null)
  const [trace, setTrace] = useState<CustomerTrace | null>(null)

  const options = useMemo(() => buildOptions(rows), [rows])

  // Open and pre-select when triggered externally (CustomerTable row click).
  useEffect(() => {
    if (!initialCustomer) return
    const opt = options.find(o => o.code === initialCustomer) ?? null
    setSelected(opt); setTrace(opt ? traceCustomer(rows, opt.code) : null); setOpen(true)
  }, [initialCustomer, options, rows])

  function handleSelect(_: React.SyntheticEvent, opt: CustomerOption | null) {
    setSelected(opt)
    setTrace(opt ? traceCustomer(rows, opt.code) : null)
  }

  return (
    <>
      <Button variant="outlined" size="small" onClick={() => setOpen(true)}>
        Xem chi tiết khách hàng
      </Button>
      <Dialog open={open} onClose={() => { setOpen(false); onClose?.() }} fullWidth maxWidth="xl">
        <DialogTitle>Chi tiết khách hàng</DialogTitle>
        <DialogContent>
          <Autocomplete
            options={options}
            getOptionLabel={o => o.label}
            filterOptions={filterOptions}
            value={selected}
            onChange={handleSelect}
            renderInput={p => <TextField {...p} label="Tìm khách hàng (mã hoặc tên)" size="small" />}
            sx={{ mb: 2, mt: 1 }}
          />
          {trace && trace.incomplete && (
            <Alert severity="info" sx={{ mb: 2 }}>
              Kỳ này được lưu trước khi có tính năng chi tiết. Hãy tính và lưu lại để xem.
            </Alert>
          )}
          {trace && !trace.incomplete && <TraceBody trace={trace} rates={rates} />}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => { setOpen(false); onClose?.() }}>Đóng</Button>
        </DialogActions>
      </Dialog>
    </>
  )
}
