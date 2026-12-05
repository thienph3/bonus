/**
 * DashboardContent — presentational layer for the AppState machine.
 * Accepts appState and state data as props; routes to the correct view.
 * Exported as a named export so tests can render it directly with specific states.
 */
import Box from '@mui/material/Box'
import type { AppState, PreviewData } from './types'
import type { DataProfile } from '../core/profile'
import InitialView from './InitialView'
import ProcessingView from './ProcessingView'
import PreviewView from './PreviewView'
import ExportedView from './ExportedView'
import ErrorView from './ErrorView'
import OverviewView from './overview/OverviewView'

export interface DashboardContentProps {
  appState: AppState
  previewData: PreviewData | null
  overviewData: DataProfile | null
  errorMsg: string
  logs: string[]
  progressStep: number
  progressMsg: string
  onFileOpen: () => void
  onCalculate: () => void
  onExport: () => void
  onSaveRun: () => void
  onBack: () => void
  /** Provided only when parsed data exists in the worker (calculate error path). */
  onRetryCalculate?: () => void
}

export function DashboardContent({
  appState, previewData, overviewData, errorMsg, logs, progressStep, progressMsg,
  onFileOpen, onCalculate, onExport, onSaveRun, onBack, onRetryCalculate,
}: DashboardContentProps) {
  return (
    <Box sx={{ flex: 1, overflowY: 'auto' }}>
      {appState === 'initial' && <InitialView onFileOpen={onFileOpen} />}
      {appState === 'processing' && (
        <ProcessingView step={progressStep} message={progressMsg} logs={logs} />
      )}
      {appState === 'overview' && overviewData && (
        <OverviewView profile={overviewData} onCalculate={onCalculate} onNewFile={onFileOpen} />
      )}
      {appState === 'preview' && previewData && (
        <PreviewView data={previewData} onExport={onExport} onSaveRun={onSaveRun} onNewFile={onFileOpen} />
      )}
      {appState === 'exported' && <ExportedView onBack={onBack} />}
      {appState === 'error' && (
        <ErrorView msg={errorMsg} onRetry={onFileOpen} onRetryCalculate={onRetryCalculate} />
      )}
    </Box>
  )
}
