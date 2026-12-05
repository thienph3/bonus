/**
 * ProcessingView — shown while the pipeline Web Worker is running.
 * Displays a progress indicator with step label, and a collapsible
 * console log showing only pipeline step messages (no cell content).
 */
import { useState } from 'react'
import Box from '@mui/material/Box'
import CircularProgress from '@mui/material/CircularProgress'
import LinearProgress from '@mui/material/LinearProgress'
import Typography from '@mui/material/Typography'
import Collapse from '@mui/material/Collapse'
import IconButton from '@mui/material/IconButton'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import ExpandLessIcon from '@mui/icons-material/ExpandLess'

const TOTAL_STEPS = 7

interface Props { step: number; message: string; logs: string[] }

export default function ProcessingView({ step, message, logs }: Props) {
  const [expanded, setExpanded] = useState(false)
  const pct = step > 0 ? (step / TOTAL_STEPS) * 100 : 0
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', pt: 6, gap: 2, px: 2 }}>
      <CircularProgress />
      <Typography>{message || 'Đang xử lý...'}</Typography>
      {step > 0 && (
        <Box sx={{ width: '100%', maxWidth: 420 }}>
          <LinearProgress variant="determinate" value={pct} />
          <Typography variant="caption" color="text.secondary">Bước {step}/{TOTAL_STEPS}</Typography>
        </Box>
      )}
      {logs.length > 0 && (
        <Box sx={{ width: '100%', maxWidth: 600, border: 1, borderColor: 'divider', borderRadius: 1 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', px: 1.5, py: 0.5, cursor: 'pointer' }}
            onClick={() => setExpanded(e => !e)}>
            <Typography variant="caption" sx={{ flex: 1 }}>Nhật ký ({logs.length})</Typography>
            <IconButton size="small" aria-label={expanded ? 'Thu gọn nhật ký' : 'Mở rộng nhật ký'}>
              {expanded ? <ExpandLessIcon fontSize="small" /> : <ExpandMoreIcon fontSize="small" />}
            </IconButton>
          </Box>
          <Collapse in={expanded}>
            <Box sx={{ p: 1, maxHeight: 200, overflowY: 'auto', fontFamily: 'monospace', fontSize: 11 }}>
              {logs.map((l, i) => <div key={i}>{l}</div>)}
            </Box>
          </Collapse>
        </Box>
      )}
    </Box>
  )
}
