import type { ComponentProps } from 'react'
import { cn } from '../foundations/cn'

export type BadgeTone = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'solid'

const dotByDefault: Record<BadgeTone, boolean> = {
  neutral: false,
  success: true,
  warning: true,
  danger: true,
  info: true,
  solid: false,
}

export type BadgeProps = ComponentProps<'span'> & {
  /** Neutral is grey; solid is filled with the accent colour. */
  tone?: BadgeTone
  /** The small dot before the text. On by default for success, warning, danger and info. */
  dot?: boolean
}

/** A short status label: Paid, Pending, Overdue. */
export function Badge({ tone = 'neutral', dot = dotByDefault[tone], className, children, ...rest }: BadgeProps) {
  return (
    <span {...rest} className={cn('k-badge', tone !== 'neutral' && `k-badge--${tone}`, className)}>
      {dot && <span className="k-dot" />}
      {children}
    </span>
  )
}
