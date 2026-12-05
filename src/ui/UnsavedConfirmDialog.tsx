/**
 * UnsavedConfirmDialog — confirm discarding an unsaved calculation result.
 * Props come from useUnsavedGuard.dialogProps.
 */
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogContentText from '@mui/material/DialogContentText'
import type { UnsavedGuardDialogProps } from './hooks/useUnsavedGuard'

export default function UnsavedConfirmDialog({ open, onConfirm, onCancel }: UnsavedGuardDialogProps) {
  return (
    <Dialog open={open} onClose={onCancel}>
      <DialogContent>
        <DialogContentText>Kết quả chưa được lưu. Bỏ kết quả này?</DialogContentText>
      </DialogContent>
      <DialogActions>
        <Button onClick={onCancel}>Hủy</Button>
        <Button onClick={onConfirm} color="error" autoFocus>Bỏ kết quả</Button>
      </DialogActions>
    </Dialog>
  )
}
