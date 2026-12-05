/**
 * DashboardContent — presentational layer for the AppState machine.
 * Accepts appState and state data as props; routes to the correct view.
 * Exported as a named export so tests can render it directly with specific states.
 */
import Box from '@mui/material/Box'
import type { AppState, PreviewData } from './types'
import type { DataProfile } from '../core/profile'
import type { RunInfo } from '../api/types'
import type { Merge } from '../core/types'
import InitialView from './InitialView'
import ProcessingView from './ProcessingView'
import PreviewView from './PreviewView'
import ExportedView from './ExportedView'
import ErrorView from './ErrorView'
import OverviewView from './overview/OverviewView'
import RunListPage from './runs/RunListPage'
import { ErrorBoundary } from './ErrorBoundary'

export interface RunsViewProps {
  runs: RunInfo[]
  onOpen: (id: string) => void
  onExport: (id: string) => void
  onDelete: (id: string) => void
  onDeleteAll: () => void
  onClose: () => void
}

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
  /** Provided to render the run list page when appState === 'runs'. */
  runsView?: RunsViewProps
  /** Merge confirmed from look-alike group dialog → remerge + recompute overview. */
  onMerge?: (merge: Merge) => void
  /** Export issues list (CKTT_can_sua.xlsx). */
  onExportIssues?: () => void
}

export function DashboardContent({
  appState, previewData, overviewData, errorMsg, logs, progressStep, progressMsg,
  onFileOpen, onCalculate, onExport, onSaveRun, onBack, onRetryCalculate, runsView,
  onMerge, onExportIssues,
}: DashboardContentProps) {
  return (
    <ErrorBoundary>
      <Box sx={{ flex: 1, overflowY: 'auto' }}>
      {appState === 'initial' && <InitialView onFileOpen={onFileOpen} />}
      {appState === 'processing' && (
        <ProcessingView step={progressStep} message={progressMsg} logs={logs} />
      )}
      {appState === 'overview' && overviewData && (
        <OverviewView profile={overviewData} onCalculate={onCalculate} onNewFile={onFileOpen}
          onMerge={onMerge} onExportIssues={onExportIssues} />
      )}
      {appState === 'preview' && previewData && (
        <PreviewView data={previewData} onExport={onExport} onSaveRun={onSaveRun} onNewFile={onFileOpen} />
      )}
      {appState === 'exported' && <ExportedView onBack={onBack} />}
      {appState === 'error' && (
        <ErrorView msg={errorMsg} onRetry={onFileOpen} onRetryCalculate={onRetryCalculate} />
      )}
      {appState === 'runs' && runsView && <RunListPage {...runsView} />}
      </Box>
    </ErrorBoundary>
  )
}
