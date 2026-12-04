/**
 * Dashboard — container that owns the AppState machine.
 * Uses useWorker and useRuns hooks to keep this file ≤ 150 LOC.
 */
import { useState, useEffect, useRef, useCallback } from 'react'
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
import type { PipelineResult } from '../core/pipeline'
import { DashboardContent } from './DashboardContent'
import RunSelector from './RunSelector'
import SaveRunDialog from './SaveRunDialog'
import StorageBanner from './StorageBanner'
import { reconstructResult } from './exportHelpers'
import { flatSummary } from './flatSummary'
import { useWorker } from './hooks/useWorker'
import { useRuns } from './hooks/useRuns'

interface Props { onUnauthorized: () => void }

export default function Dashboard({ onUnauthorized }: Props) {
  const [appState, setAppState] = useState<AppState>('initial')
  const [previewData, setPreviewData] = useState<PreviewData | null>(null)
  const [errorMsg, setErrorMsg] = useState('')
  const [logs, setLogs] = useState<string[]>([])
  const [step, setStep] = useState(0)
  const [stepMsg, setStepMsg] = useState('')
  const [saveOpen, setSaveOpen] = useState(false)
  const [snackbar, setSnackbar] = useState('')
  const fileRef = useRef<HTMLInputElement | null>(null)
  const { mode, setMode } = useColorScheme()

  const { runs, loadRuns, handleOpen, handleDelete, handleDeleteAll } = useRuns({
    onUnauthorized,
    onError: setSnackbar,
    onOpenResult: (data) => {
      setPreviewData({ result: reconstructResult(data), period: data.info.period, runId: data.info.id })
      setAppState('preview')
    },
  })

  const { startRun, startExport } = useWorker({
    onProgress: (s, m) => { setStep(s); setStepMsg(m); setLogs(ls => [...ls, m]) },
    onDone: (result: PipelineResult) => {
      setPreviewData({ result, period: '', runId: undefined }); setAppState('preview')
    },
    onError: (m) => { setErrorMsg(m); setAppState('error') },
    onExportDone: () => setAppState('exported'),
    onExportError: setSnackbar,
  })

  useEffect(() => { void loadRuns() }, [loadRuns])

  const handleFileChange = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return
    e.target.value = ''
    setAppState('processing'); setLogs([]); setStep(0); setStepMsg('')
    await startRun(file)
  }, [startRun])

  const handleSaveRun = useCallback(async (name: string, period: string) => {
    if (!previewData) return
    const { result } = previewData
    // SHORTCUT: encodeChunks (JSON + gzip) and decodeChunk run on the main thread inside
    // uploadRun/openRun — blocks ~100–500 ms at 32k rows.
    // Upgrade path: move serialization into the Web Worker via a save/open message pair.
    try {
      const id = await uploadRun({
        name, period, results: result.rows, matching: result.matchingDetails,
        meta: { warnings: result.warnings, summaryRows: result.summary, validationMessage: result.validationMessage, totals: result.totals },
        summary: flatSummary(result),
      })
      setPreviewData(pd => pd ? { ...pd, period, runId: id } : null)
      await loadRuns()
    } catch (err) {
      if (err instanceof UnauthorizedError) { onUnauthorized(); return }
      const status = err instanceof ApiError ? err.status : 0
      const msg = (status === 413 || status === 409) ? 'Dữ liệu vượt giới hạn lưu trữ'
        : status === 503 ? 'Máy chủ chưa được cấu hình' : 'Không thực hiện được, thử lại'
      throw new Error(msg)
    }
  }, [previewData, loadRuns, onUnauthorized])

  // Export only from a shown result: during processing previewData may still hold the previous run.
  const handleExport = useCallback(() => {
    if (previewData && (appState === 'preview' || appState === 'exported')) startExport(previewData)
  }, [appState, previewData, startExport])

  const handleLogout = useCallback(async () => {
    try { await logout() } catch { /* ignore */ }
    onUnauthorized()
  }, [onUnauthorized])

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'o') { e.preventDefault(); fileRef.current?.click() }
      if ((e.ctrlKey || e.metaKey) && e.key === 'e') { e.preventDefault(); handleExport() }
    }
    document.addEventListener('keydown', h)
    return () => document.removeEventListener('keydown', h)
  }, [handleExport])

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
      <AppBar position="static">
        <Toolbar>
          <Typography variant="h6" sx={{ flex: 1 }}>CKTT — Đối trừ công nợ</Typography>
          <IconButton color="inherit" onClick={() => setMode(mode === 'light' ? 'dark' : 'light')} title="Đổi theme">
            {mode === 'dark' ? <LightModeIcon /> : <DarkModeIcon />}
          </IconButton>
          <IconButton color="inherit" onClick={handleLogout} title="Đăng xuất"><LogoutIcon /></IconButton>
        </Toolbar>
      </AppBar>
      <RunSelector runs={runs} onOpen={handleOpen} onDelete={handleDelete} onDeleteAll={handleDeleteAll} />
      <Box sx={{ flex: 1, maxWidth: 960, mx: 'auto', width: '100%' }}>
        <DashboardContent appState={appState} previewData={previewData} errorMsg={errorMsg} logs={logs}
          progressStep={step} progressMsg={stepMsg} onFileOpen={() => fileRef.current?.click()}
          onExport={handleExport} onSaveRun={() => setSaveOpen(true)} onBack={() => setAppState('preview')} />
      </Box>
      <StorageBanner />
      <SaveRunDialog open={saveOpen} onClose={() => setSaveOpen(false)} onSave={handleSaveRun} />
      <Snackbar open={snackbar !== ''} autoHideDuration={4000} onClose={() => setSnackbar('')}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}>
        <Alert severity="error" onClose={() => setSnackbar('')}>{snackbar}</Alert>
      </Snackbar>
      <input data-testid="file-input" ref={fileRef} type="file" accept=".xlsx" style={{ display: 'none' }}
        onChange={handleFileChange} />
    </Box>
  )
}
