import { useId, type ReactNode } from 'react'
import { Button } from '../atoms/Button'
import { cn } from '../foundations/cn'
import { Modal } from './Modal'

export type DialogProps = {
  open: boolean
  /** Called on Escape, a click on the background or the close button. Set `open` to false in it. */
  onClose: () => void
  title: ReactNode
  /** A quieter line under the title. */
  description?: ReactNode
  /** The buttons along the bottom, right-aligned: the main action last. */
  footer?: ReactNode
  /** The widest it gets: `sm` is 380 pixels, `md` 520, `lg` 720. On a phone it fills the width. */
  size?: 'sm' | 'md' | 'lg'
  /** What the close button is called. */
  closeLabel?: string
  className?: string
  /** The content. It is only in the page while the dialog is open, so a form starts fresh each time. */
  children?: ReactNode
}

/** A window over the page for one short task, such as adding a client. */
export function Dialog({
  open,
  onClose,
  title,
  description,
  footer,
  size = 'sm',
  closeLabel = 'Close',
  className,
  children,
}: DialogProps) {
  const id = useId()
  const titleId = `${id}-title`
  const descriptionId = `${id}-description`
  return (
    <Modal
      open={open}
      onClose={onClose}
      className={cn('k-modal', size !== 'sm' && `k-modal--${size}`, className)}
      aria-labelledby={titleId}
      aria-describedby={description != null ? descriptionId : undefined}
    >
      <div className="k-modal-head">
        <div className="k-modal-heading">
          <h2 className="k-modal-title" id={titleId}>
            {title}
          </h2>
          {description != null && (
            <p className="k-modal-desc" id={descriptionId}>
              {description}
            </p>
          )}
        </div>
        <Button
          variant="ghost"
          icon="x"
          iconOnly
          aria-label={closeLabel}
          className="k-modal-close"
          onClick={onClose}
        />
      </div>
      <div className="k-modal-body">{children}</div>
      {footer != null && <div className="k-modal-foot">{footer}</div>}
    </Modal>
  )
}
