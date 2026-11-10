import { useId, type ReactNode } from 'react'
import { Button } from '../atoms/Button'
import { cn } from '../foundations/cn'
import { Icon } from '../foundations/Icon'
import type { IconName } from '../foundations/icons'
import { Modal } from './Modal'

export type ConfirmDialogProps = {
  open: boolean
  /** Called on Cancel and on Escape. Set `open` to false in it. */
  onClose: () => void
  /** Called on the confirm button. The dialog stays open: close it once the work is done. */
  onConfirm: () => void
  /** The question: "Delete Thandi Mokoena?". */
  title: ReactNode
  /** What will happen, and whether it can be undone. */
  description: ReactNode
  /** Names the action itself: "Delete", not "OK". */
  confirmLabel: string
  cancelLabel?: string
  /** For something that cannot be undone: a red confirm button and the red icon above the title. */
  destructive?: boolean
  /** The icon above the title. A destructive dialog shows the bin unless told otherwise. */
  icon?: IconName
  /** While the action runs: the confirm button shows a spinner and the dialog cannot be closed. */
  loading?: boolean
  className?: string
}

/**
 * Asks before doing something that matters. Focus starts on Cancel, and a click on the background
 * does not close it, so nothing is confirmed or dismissed by accident.
 */
export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Cancel',
  destructive = false,
  icon = destructive ? 'trash' : undefined,
  loading = false,
  className,
}: ConfirmDialogProps) {
  const id = useId()
  const titleId = `${id}-title`
  const descriptionId = `${id}-description`
  return (
    <Modal
      open={open}
      onClose={onClose}
      role="alertdialog"
      closeOnBackdrop={false}
      locked={loading}
      className={cn('k-modal', className)}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
    >
      <div className="k-confirm-body">
        {icon && (
          <span className={cn('k-confirm-icon', destructive && 'k-confirm-icon--danger')}>
            <Icon name={icon} />
          </span>
        )}
        <h2 className="k-modal-title" id={titleId}>
          {title}
        </h2>
        <p className="k-modal-desc" id={descriptionId}>
          {description}
        </p>
      </div>
      <div className="k-modal-foot">
        <Button variant="secondary" disabled={loading} onClick={onClose}>
          {cancelLabel}
        </Button>
        <Button variant={destructive ? 'danger' : 'primary'} loading={loading} onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </div>
    </Modal>
  )
}
