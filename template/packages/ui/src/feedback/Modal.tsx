import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { registerModal } from './modalStack'

export type ModalProps = {
  open: boolean
  onClose: () => void
  /** `alertdialog` is for a question that must be answered, such as a confirmation. */
  role?: 'alertdialog'
  /** Whether a click on the dimmed background closes it. */
  closeOnBackdrop?: boolean
  /** Ignores Escape and background clicks, while work is under way that should not be walked away from. */
  locked?: boolean
  className?: string
  'aria-labelledby'?: string
  'aria-describedby'?: string
  children: ReactNode
}

/**
 * The part Dialog, ConfirmDialog and Sheet share: a native <dialog> opened as a modal. The browser keeps
 * focus inside it, closes it on Escape, draws it above the page and hands focus back when it closes.
 * It stays where it is in the tree, inside .kit, so it keeps the theme's colours.
 */
export function Modal({
  open,
  onClose,
  role,
  closeOnBackdrop = true,
  locked = false,
  className,
  children,
  ...aria
}: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const pressedBackdrop = useRef(false)

  // Before the browser paints, so the dialog and its content appear and go in the same frame.
  useLayoutEffect(() => {
    const dialog = ref.current
    if (!open || !dialog) return
    if (!dialog.open) dialog.showModal()
    const release = registerModal(dialog)
    return () => {
      release()
      if (dialog.open) dialog.close()
    }
  }, [open])

  function requestClose() {
    if (!locked) onClose()
  }

  return (
    <dialog
      ref={ref}
      role={role}
      className={className}
      {...aria}
      onCancel={(event) => {
        // Only Escape on this dialog counts: a cancelled file picker inside sends the same event.
        if (event.target !== event.currentTarget) return
        // The parent decides whether it closes, so the browser is stopped from closing it by itself.
        event.preventDefault()
        requestClose()
      }}
      onClose={(event) => {
        // The browser can still close it by itself (Escape pressed twice, the back gesture on Android).
        // The parent is told, so its `open` does not go on saying true.
        if (event.target === event.currentTarget && !event.currentTarget.open && open) onClose()
      }}
      onMouseDown={(event) => {
        pressedBackdrop.current = event.target === event.currentTarget
      }}
      onClick={(event) => {
        // A click on the background lands on the <dialog> itself. The press must have started there
        // too, so dragging to select text and letting go outside does not close it.
        if (closeOnBackdrop && pressedBackdrop.current && event.target === event.currentTarget) requestClose()
      }}
    >
      {open && children}
    </dialog>
  )
}
