/**
 * ExportedView — success state shown after a successful Excel export.
 * Shows export_success illustration and a back button.
 */
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import exportSuccessImg from '../assets/export_success.png'

interface Props { onBack: () => void }

export default function ExportedView({ onBack }: Props) {
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', pt: 6, gap: 2 }}>
      <Box component="img" src={exportSuccessImg} alt="Xuất file thành công"
        sx={{ width: 200, maxWidth: '90%' }} />
      <Typography variant="h6">Xuất file thành công!</Typography>
      <Button variant="contained" onClick={onBack}>Quay lại kết quả</Button>
    </Box>
  )
}
