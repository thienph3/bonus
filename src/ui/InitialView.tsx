/**
 * InitialView — empty state for the dashboard.
 * Shows illustration, file-open button (Ctrl+O), column guide dialog,
 * and template download link.
 */
import { useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import Alert from '@mui/material/Alert'
import FolderOpenIcon from '@mui/icons-material/FolderOpen'
import DescriptionIcon from '@mui/icons-material/Description'
import HelpOutlineIcon from '@mui/icons-material/Help'
import ColumnGuideDialog from './ColumnGuideDialog'
import initialStateImg from '../assets/initial_state.png'

interface Props { onFileOpen: () => void }

export default function InitialView({ onFileOpen }: Props) {
  const [guideOpen, setGuideOpen] = useState(false)
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', pt: 6, gap: 2 }}>
      <Box component="img" src={initialStateImg} alt="Trạng thái ban đầu" sx={{ width: 240, maxWidth: '90%' }} />
      <Button variant="contained" size="large" startIcon={<FolderOpenIcon />} onClick={onFileOpen}>
        Chọn file Excel
      </Button>
      <Typography variant="caption" color="text.secondary" align="center">
        Ctrl+O để mở nhanh · File cần 3 sheet: Data, level_config, holiday_config
      </Typography>
      <Alert severity="info" sx={{ maxWidth: 440 }}>
        Chỉ dùng cho sổ chi tiết TK 131 (phải thu khách hàng)
      </Alert>
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', justifyContent: 'center' }}>
        <Button variant="outlined" size="small" startIcon={<HelpOutlineIcon />} onClick={() => setGuideOpen(true)}>
          Hướng dẫn cột
        </Button>
        <Button variant="outlined" size="small" startIcon={<DescriptionIcon />}
          component="a" href="/template.xlsx" download="template.xlsx">
          Tải file mẫu
        </Button>
      </Box>
      <ColumnGuideDialog open={guideOpen} onClose={() => setGuideOpen(false)} />
    </Box>
  )
}
