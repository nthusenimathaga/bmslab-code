import { cloneElement, useId, useState, type ReactElement, type ReactNode } from 'react'
import { cn } from '../foundations/cn'

export type TooltipProps = {
  /** The tooltip's text. Keep it to a few words. */
  label: ReactNode
  /** The one element the tooltip explains. It must take focus (a button or a link), so keyboard users get it too. */
  children: ReactElement<{ 'aria-describedby'?: string }>
  side?: 'top' | 'bottom'
  /** Forces the tooltip open or shut. Leave out to follow hover and focus. */
  open?: boolean
  className?: string
}

/** A short hint that appears above an element on hover or focus. Escape hides it. */
export function Tooltip({ label, children, side = 'top', open, className }: TooltipProps) {
  const id = useId()
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const [dismissed, setDismissed] = useState(false)
  const visible = open ?? ((hovered || focused) && !dismissed)

  function show(set: (value: boolean) => void) {
    set(true)
    setDismissed(false)
  }

  return (
    <span
      className={cn('k-tip-wrap', className)}
      onMouseEnter={() => show(setHovered)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => show(setFocused)}
      onBlur={() => setFocused(false)}
      onKeyDown={(event) => {
        if (event.key === 'Escape') setDismissed(true)
      }}
    >
      {/* Always in the page, only hidden, so the trigger's description is there for screen readers. */}
      <span
        role="tooltip"
        id={id}
        className={cn('k-tip', side === 'bottom' && 'k-tip--bottom', visible && 'k-tip--open')}
      >
        {label}
      </span>
      {cloneElement(children, {
        'aria-describedby': [children.props['aria-describedby'], id].filter(Boolean).join(' '),
      })}
    </span>
  )
}
