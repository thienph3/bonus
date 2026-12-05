/**
 * Dashboard — container that owns the AppState machine.
 * Flow: initial → processing (parse) → overview → processing (calculate) → preview → exported.
 */
import { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import AppBar from '@mui/material/AppBar'
import Box from '@mui/material/Box'
import IconButton from '@mui/material/IconButton'
import Snackbar from '@mui/material/Snackbar'
import Alert from '@mui/material/Alert'
import Toolbar from '@mui/material/Toolbar'
import Typography from '@mui/material/Typography'
import DarkModeIcon from '@mui/icons-material/DarkMode'
import LightModeIcon from '@mui/icons-material/LightMode'
import LogoutIcon from '@mui/icons-material/Logout'
import { useColorScheme } from '@mui/material/styles'
import { uploadRun, logout, UnauthorizedError, ApiError } from '../api/client'
import type { AppState, PreviewData } from './types'
import type { DataProfile } from '../core/profile'
import type { PipelineResult } from '../core/pipeline'
import { DashboardContent } from './DashboardContent'
import RunSelector from './RunSelector'
import SaveRunDialog from './SaveRunDialog'
import StorageBanner from './StorageBanner'
import UnsavedConfirmDialog from './UnsavedConfirmDialog'
import { reconstructResult } from './exportHelpers'
import { flatSummary } from './flatSummary'
import { useWorker, deriveExportPeriod } from './hooks/useWorker'
import { useRuns } from './hooks/useRuns'
import { useUnsavedGuard } from './hooks/useUnsavedGuard'

interface Props { onUnauthorized: () => void }

export default function Dashboard({ onUnauthorized }: Props) {
  const [appState, setAppState] = useState<AppState>('initial')
  const [previewData, setPreviewData] = useState<PreviewData | null>(null)
  const [overviewData, setOverviewData] = useState<DataProfile | null>(null)
  const [errorMsg, setErrorMsg] = useState('')
  const [logs, setLogs] = useState<string[]>([])
  const [step, setStep] = useState(0)
  const [stepMsg, setStepMsg] = useState('')
  const [saveOpen, setSaveOpen] = useState(false)
  const [snackbar, setSnackbar] = useState('')
  // Track whether the last action was 'calculate' (so we can offer Tính toán lại after error).
  const lastActionRef = useRef<'parse' | 'calculate'>('parse')
  const fileRef = useRef<HTMLInputElement | null>(null)
  const { mode, setMode } = useColorScheme()
  const isUnsaved = (appState === 'preview' || appState === 'exported') && !!previewData && !previewData.runId
  const { guardAction, dialogProps } = useUnsavedGuard(isUnsaved)
  const { runs, loadRuns, handleOpen, handleDelete, handleDeleteAll } = useRuns({
    onUnauthorized, onError: setSnackbar,
    onOpenResult: (data) => { setPreviewData({ result: reconstructResult(data), period: data.info.period, runId: data.info.id }); setAppState('preview') },
  })
  const guardedHandleOpen = useCallback((id: string) => guardAction(() => handleOpen(id)), [guardAction, handleOpen])
  const resetProgress = useCallback(() => { setLogs([]); setStep(0); setStepMsg('') }, [])
  const { startParse, startCalculate, startExport } = useWorker({
    onProgress: (s, m) => { setStep(s); setStepMsg(m); setLogs(ls => [...ls, m]) },
    onParsed: (overview: DataProfile) => { setOverviewData(overview); setAppState('overview') },
    onDone: (result: PipelineResult) => { setPreviewData({ result, period: '', runId: undefined }); setAppState('preview') },
    onError: (m) => { setErrorMsg(m); setAppState('error') },
    onExportDone: () => setAppState('exported'),
    onExportError: setSnackbar,
  })
  useEffect(() => { void loadRuns() }, [loadRuns])
  const handleFileChange = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return
    e.target.value = ''
    lastActionRef.current = 'parse'
    setOverviewData(null)
    setAppState('processing'); resetProgress()
    await startParse(file)
  }, [startParse, resetProgress])
  const handleCalculate = useCallback(() => {
    lastActionRef.current = 'calculate'
    setAppState('processing'); resetProgress(); startCalculate()
  }, [startCalculate, resetProgress])
  const handleRetryCalculate = useCallback(() => {
    lastActionRef.current = 'calculate'
    setAppState('processing'); resetProgress(); startCalculate()
  }, [startCalculate, resetProgress])
  const handleSaveRun = useCallback(async (name: string, period: string) => {
    if (!previewData) return
    const { result } = previewData
    // SHORTCUT: JSON+gzip on main thread blocks ~100–500ms at 32k rows — move to Worker via save/open messages.
    try {
      const id = await uploadRun({ name, period, results: result.rows, matching: result.matchingDetails, meta: { warnings: result.warnings, summaryRows: result.summary, validationMessage: result.validationMessage, totals: result.totals }, summary: flatSummary(result) })
      setPreviewData(pd => pd ? { ...pd, period, runId: id } : null)
      await loadRuns()
    } catch (err) {
      if (err instanceof UnauthorizedError) { onUnauthorized(); return }
      const status = err instanceof ApiError ? err.status : 0
      throw new Error((status === 413 || status === 409) ? 'Dữ liệu vượt giới hạn lưu trữ' : status === 503 ? 'Máy chủ chưa được cấu hình' : 'Không thực hiện được, thử lại')
    }
  }, [previewData, loadRuns, onUnauthorized])
  const handleExport = useCallback(() => { if (previewData && (appState === 'preview' || appState === 'exported')) startExport(previewData) }, [appState, previewData, startExport])
  const openFile = useCallback(() => guardAction(() => fileRef.current?.click()), [guardAction])
  const handleLogout = useCallback(() => { guardAction(async () => { try { await logout() } catch { /* ignore */ } onUnauthorized() }) }, [guardAction, onUnauthorized])
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'o') { e.preventDefault(); openFile() }
      if ((e.ctrlKey || e.metaKey) && e.key === 'e') { e.preventDefault(); handleExport() }
    }
    document.addEventListener('keydown', h)
    return () => document.removeEventListener('keydown', h)
  }, [handleExport, openFile])
  const defaultPeriod = useMemo(() => previewData ? deriveExportPeriod(previewData) : '', [previewData])
  // Offer Tính toán lại when error came from calculate (overviewData still set, worker has data).
  const canRetryCalculate = appState === 'error' && lastActionRef.current === 'calculate' && overviewData !== null
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
      <AppBar position="static">
        <Toolbar>
          <Typography variant="h6" sx={{ flex: 1 }}>CKTT — Đối trừ công nợ</Typography>
          <IconButton color="inherit" onClick={() => setMode(mode === 'light' ? 'dark' : 'light')} title="Đổi giao diện sáng/tối" aria-label="Đổi giao diện sáng/tối">
            {mode === 'dark' ? <LightModeIcon /> : <DarkModeIcon />}
          </IconButton>
          <IconButton color="inherit" onClick={handleLogout} title="Đăng xuất" aria-label="Đăng xuất"><LogoutIcon /></IconButton>
        </Toolbar>
      </AppBar>
      <RunSelector runs={runs} onOpen={guardedHandleOpen} onDelete={handleDelete} onDeleteAll={handleDeleteAll} />
      <Box sx={{ flex: 1, maxWidth: 960, mx: 'auto', width: '100%' }}>
        <DashboardContent appState={appState} previewData={previewData} overviewData={overviewData}
          errorMsg={errorMsg} logs={logs} progressStep={step} progressMsg={stepMsg}
          onFileOpen={openFile} onCalculate={handleCalculate}
          onExport={handleExport} onSaveRun={() => setSaveOpen(true)} onBack={() => setAppState('preview')}
          onRetryCalculate={canRetryCalculate ? handleRetryCalculate : undefined} />
      </Box>
      <StorageBanner />
      <SaveRunDialog open={saveOpen} onClose={() => setSaveOpen(false)} onSave={handleSaveRun} defaultPeriod={defaultPeriod} />
      <UnsavedConfirmDialog {...dialogProps} />
      <Snackbar open={snackbar !== ''} autoHideDuration={4000} onClose={() => setSnackbar('')} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}>
        <Alert severity="error" onClose={() => setSnackbar('')}>{snackbar}</Alert>
      </Snackbar>
      <input data-testid="file-input" ref={fileRef} type="file" accept=".xlsx" style={{ display: 'none' }} onChange={handleFileChange} />
    </Box>
  )
}
