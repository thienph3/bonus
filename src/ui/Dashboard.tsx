/**
 * Dashboard — container that owns the AppState machine.
 * Flow: initial → processing (parse) → overview → processing (calculate) → preview → exported.
 */
import { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import AppBar from '@mui/material/AppBar'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import Snackbar from '@mui/material/Snackbar'
import Alert from '@mui/material/Alert'
import Toolbar from '@mui/material/Toolbar'
import Typography from '@mui/material/Typography'
import DarkModeIcon from '@mui/icons-material/DarkMode'
import LightModeIcon from '@mui/icons-material/LightMode'
import LogoutIcon from '@mui/icons-material/Logout'
import { useColorScheme } from '@mui/material/styles'
import { logout } from '../api/client'
import type { AppState, PreviewData } from './types'
import type { DataProfile } from '../core/profile'
import type { PipelineResult } from '../core/pipeline'
import type { Merge } from '../core/types'
import { DashboardContent } from './DashboardContent'
import SaveRunDialog from './SaveRunDialog'
import StorageBanner from './StorageBanner'
import UnsavedConfirmDialog from './UnsavedConfirmDialog'
import { reconstructResult, extractMerges } from './exportHelpers'
import { useWorker, deriveExportPeriod } from './hooks/useWorker'
import { useRuns } from './hooks/useRuns'
import { useUnsavedGuard } from './hooks/useUnsavedGuard'
import { useSaveRun } from './hooks/useSaveRun'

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
  const [merges, setMerges] = useState<Merge[]>([])
  // Track whether the last action was 'calculate' (so we can offer Tính toán lại after error).
  const lastActionRef = useRef<'parse' | 'calculate'>('parse')
  const fileRef = useRef<HTMLInputElement | null>(null)
  const prevStateRef = useRef<AppState>('initial')
  const autoExportRef = useRef(false)
  const { mode, setMode } = useColorScheme()
  const isUnsaved = (appState === 'preview' || appState === 'exported' || appState === 'runs') && !!previewData && !previewData.runId
  const { guardAction, dialogProps } = useUnsavedGuard(isUnsaved)
  const { runs, loadRuns, handleOpen, handleDelete, handleDeleteAll } = useRuns({
    onUnauthorized, onError: (msg) => { autoExportRef.current = false; setSnackbar(msg) },
    onOpenResult: (data) => {
      const pd: PreviewData = { result: reconstructResult(data), period: data.info.period, runId: data.info.id, merges: extractMerges(data) }
      setPreviewData(pd)
      if (autoExportRef.current) { autoExportRef.current = false; setAppState('exported'); startExport(pd) } else setAppState('preview') },
  })
  const guardedHandleOpen = useCallback((id: string) => guardAction(() => handleOpen(id)), [guardAction, handleOpen])
  const resetProgress = useCallback(() => { setLogs([]); setStep(0); setStepMsg('') }, [])
  const { startParse, startCalculate, startRemerge, startExportIssues, startExport } = useWorker({
    onProgress: (s, m) => { setStep(s); setStepMsg(m); setLogs(ls => [...ls, m]) },
    onParsed: (overview: DataProfile) => { setOverviewData(overview); setAppState('overview') },
    onDone: (result: PipelineResult) => {
      const pd: PreviewData = { result, period: '', runId: undefined, merges: merges.length ? [...merges] : undefined }
      setPreviewData(pd); setAppState('preview')
    },
    onError: (m) => { setErrorMsg(m); setAppState('error') },
    onExportDone: () => setAppState('exported'),
    onExportError: setSnackbar,
    onIssuesError: setSnackbar,
  })
  useEffect(() => { void loadRuns() }, [loadRuns])
  const handleFileChange = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return
    e.target.value = ''
    lastActionRef.current = 'parse'
    setOverviewData(null); setMerges([])
    setAppState('processing'); resetProgress()
    await startParse(file)
  }, [startParse, resetProgress])
  const handleCalculate = useCallback(() => {
    lastActionRef.current = 'calculate'
    setAppState('processing'); resetProgress(); startCalculate(merges)
  }, [startCalculate, resetProgress, merges])
  const handleRetryCalculate = useCallback(() => {
    lastActionRef.current = 'calculate'
    setAppState('processing'); resetProgress(); startCalculate(merges)
  }, [startCalculate, resetProgress, merges])
  const handleMerge = useCallback((merge: Merge) => {
    const next = [...merges, merge]; setMerges(next); startRemerge(next)
  }, [merges, startRemerge])
  const handleExportIssues = useCallback(() => { startExportIssues() }, [startExportIssues])
  const handleShowRuns = useCallback(() => setAppState(s => { if (s !== 'runs') prevStateRef.current = s; return 'runs' }), [])
  const handleRunsClose = useCallback(() => setAppState(prevStateRef.current), [])
  const handleRunsExport = useCallback((id: string) => {
    void guardAction(() => { autoExportRef.current = true; return handleOpen(id) })
  }, [guardAction, handleOpen])
  const handleSaveRun = useSaveRun({ previewData, loadRuns, onUnauthorized, setPreviewData })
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
          <Button color="inherit" size="small" onClick={handleShowRuns}>Các kỳ đã lưu</Button>
          <IconButton color="inherit" onClick={() => setMode(mode === 'light' ? 'dark' : 'light')} title="Đổi giao diện sáng/tối" aria-label="Đổi giao diện sáng/tối">
            {mode === 'dark' ? <LightModeIcon /> : <DarkModeIcon />}
          </IconButton>
          <IconButton color="inherit" onClick={handleLogout} title="Đăng xuất" aria-label="Đăng xuất"><LogoutIcon /></IconButton>
        </Toolbar>
      </AppBar>
      <Box sx={{ flex: 1, maxWidth: 960, mx: 'auto', width: '100%' }}>
        <DashboardContent appState={appState} previewData={previewData} overviewData={overviewData}
          errorMsg={errorMsg} logs={logs} progressStep={step} progressMsg={stepMsg}
          onFileOpen={openFile} onCalculate={handleCalculate}
          onExport={handleExport} onSaveRun={() => setSaveOpen(true)} onBack={() => setAppState('preview')}
          onRetryCalculate={canRetryCalculate ? handleRetryCalculate : undefined}
          onMerge={handleMerge} onExportIssues={handleExportIssues}
          runsView={{ runs, onOpen: guardedHandleOpen, onExport: handleRunsExport, onDelete: handleDelete, onDeleteAll: handleDeleteAll, onClose: handleRunsClose }} />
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
