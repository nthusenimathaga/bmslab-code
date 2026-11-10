import { useEffect, useId, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'
import { cn } from '../foundations/cn'
import { menuStep } from './menuStep'

export type ShellMenuProps = {
  /** What the button shows. Its text is also the button's name for screen readers. */
  trigger: ReactNode
  triggerClassName?: string
  className?: string
  /** The links and buttons in the panel. Choosing any of them closes it. */
  children: ReactNode
}

/**
 * The shell's own small menu, behind More and behind the account avatar: a button that shows
 * and hides a panel of links and buttons. Tab and the arrow keys move through the items, and
 * Escape, a press outside or moving the focus away closes it.
 */
export function ShellMenu({ trigger, triggerClassName, className, children }: ShellMenuProps) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const panelId = useId()

  useEffect(() => {
    if (!open) return
    function closeIfOutside(event: Event) {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', closeIfOutside)
    document.addEventListener('focusin', closeIfOutside)
    return () => {
      document.removeEventListener('pointerdown', closeIfOutside)
      document.removeEventListener('focusin', closeIfOutside)
    }
  }, [open])

  /** Closes the panel and hands the focus back to the button, so it is not lost with the panel. */
  function close() {
    setOpen(false)
    button.current?.focus()
  }

  function onKeyDown(event: KeyboardEvent) {
    if (!open) return
    if (event.key === 'Escape') {
      close()
      return
    }
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : undefined
    if (!step) return
    const items = Array.from(panel.current?.querySelectorAll<HTMLElement>('a, button') ?? [])
    const next = items[menuStep(items.indexOf(document.activeElement as HTMLElement), step, items.length)]
    if (!next) return
    // Stops the page behind from scrolling.
    event.preventDefault()
    next.focus()
  }

  function onPanelClick(event: MouseEvent) {
    if ((event.target as Element).closest('a, button')) close()
  }

  return (
    <div ref={root} className={cn('k-shell-menu', className)} onKeyDown={onKeyDown}>
      <button
        ref={button}
        type="button"
        className={triggerClassName}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen(!open)}
      >
        {trigger}
      </button>
      {open && (
        <div ref={panel} id={panelId} className="k-shell-menu-panel" onClick={onPanelClick}>
          {children}
        </div>
      )}
    </div>
  )
}
