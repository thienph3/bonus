/**
 * DashboardContent — presentational layer for the AppState machine.
 * Accepts appState and state data as props; routes to the correct view.
 * Exported as a named export so tests can render it directly with specific states (T-204).
 */
import Box from '@mui/material/Box'
import type { AppState, PreviewData } from './types'
import InitialView from './InitialView'
import ProcessingView from './ProcessingView'
import PreviewView from './PreviewView'
import ExportedView from './ExportedView'
import ErrorView from './ErrorView'

export interface DashboardContentProps {
  appState: AppState
  previewData: PreviewData | null
  errorMsg: string
  logs: string[]
  progressStep: number
  progressMsg: string
  onFileOpen: () => void
  onExport: () => void
  onSaveRun: () => void
  onBack: () => void
}

export function DashboardContent({
  appState, previewData, errorMsg, logs, progressStep, progressMsg,
  onFileOpen, onExport, onSaveRun, onBack,
}: DashboardContentProps) {
  return (
    <Box sx={{ flex: 1, overflowY: 'auto' }}>
      {appState === 'initial' && <InitialView onFileOpen={onFileOpen} />}
      {appState === 'processing' && (
        <ProcessingView step={progressStep} message={progressMsg} logs={logs} />
      )}
      {appState === 'preview' && previewData && (
        <PreviewView data={previewData} onExport={onExport} onSaveRun={onSaveRun} onNewFile={onFileOpen} />
      )}
      {appState === 'exported' && <ExportedView onBack={onBack} />}
      {appState === 'error' && <ErrorView msg={errorMsg} onRetry={onFileOpen} />}
    </Box>
  )
}
