/**
 * ErrorView — error state shown when the pipeline or an API call fails.
 * Message is GENERIC — never contains cell content (plan.md W5).
 * Truncated to MAX_MSG chars to prevent rendering huge strings.
 */
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import errorStateImg from '../assets/error_state.png'

const MAX_MSG = 200

interface Props { msg: string; onRetry: () => void }

export default function ErrorView({ msg, onRetry }: Props) {
  const display = msg.length > MAX_MSG ? msg.slice(0, MAX_MSG) + '…' : msg
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', pt: 6, gap: 2, px: 2 }}>
      <Box component="img" src={errorStateImg} alt="Lỗi xảy ra" sx={{ width: 200, maxWidth: '90%' }} />
      <Typography color="error" sx={{ textAlign: 'center' }} data-testid="error-text">{display}</Typography>
      <Button variant="contained" onClick={onRetry}>Thử lại</Button>
    </Box>
  )
}
