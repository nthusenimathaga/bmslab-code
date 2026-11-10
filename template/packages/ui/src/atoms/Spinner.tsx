import type { ReactNode } from 'react'
import { cn } from '../foundations/cn'

export type SpinnerProps = {
  /** Written beside the spinner: "Loading bookings…". Without it, screen readers hear "Loading". */
  label?: ReactNode
  /**
   * `primary` is the standalone 20 pixel ring in the accent colour. `inherit` is the 16 pixel ring that
   * takes the colour of the text around it, for use inside a button or a line of text.
   */
  tone?: 'primary' | 'inherit'
  className?: string
}

/** A turning ring for a short wait. For a button, use the button's own `loading` instead. */
export function Spinner({ label, tone = 'primary', className }: SpinnerProps) {
  return (
    <span className={cn('k-spinner', className)} role="status">
      <span className={cn('k-spin', tone === 'primary' && 'k-spin--dark')} aria-hidden="true" />
      {label != null ? <span className="k-help">{label}</span> : <span className="k-sr">Loading</span>}
    </span>
  )
}
