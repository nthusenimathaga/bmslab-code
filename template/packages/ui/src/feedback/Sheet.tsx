import { useId, type ReactNode } from 'react'
import { Button } from '../atoms/Button'
import { cn } from '../foundations/cn'
import { Modal } from './Modal'

export type SheetProps = {
  open: boolean
  /** Called on Escape, a click on the background or the close button. Set `open` to false in it. */
  onClose: () => void
  title: ReactNode
  /** The buttons along the bottom. They stay in view while the content scrolls. */
  footer?: ReactNode
  /** The edge of the screen it slides in from. */
  side?: 'right' | 'left'
  /** What the close button is called. */
  closeLabel?: string
  className?: string
  /** The content. It is only in the page while the sheet is open. */
  children?: ReactNode
}

/** A panel from the side of the screen, for the details of one record while the list stays behind it. */
export function Sheet({
  open,
  onClose,
  title,
  footer,
  side = 'right',
  closeLabel = 'Close',
  className,
  children,
}: SheetProps) {
  const titleId = useId()
  return (
    <Modal
      open={open}
      onClose={onClose}
      className={cn('k-sheet', side === 'left' && 'k-sheet--left', className)}
      aria-labelledby={titleId}
    >
      <div className="k-sheet-head">
        <h2 className="k-sheet-title" id={titleId}>
          {title}
        </h2>
        <Button
          variant="ghost"
          size="sm"
          icon="x"
          iconOnly
          aria-label={closeLabel}
          className="k-sheet-close"
          onClick={onClose}
        />
      </div>
      <div className="k-sheet-body">{children}</div>
      {footer != null && <div className="k-sheet-foot">{footer}</div>}
    </Modal>
  )
}
