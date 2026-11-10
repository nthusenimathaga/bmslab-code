import type { ReactNode } from 'react'
import { cn } from '../foundations/cn'

export type DividerProps = {
  /** A word in the middle of the line, such as "or". */
  children?: ReactNode
  className?: string
}

/** A thin line between two blocks, optionally with a word in the middle. */
export function Divider({ children, className }: DividerProps) {
  if (children == null) return <hr className={cn('k-divider', className)} />
  return <div className={cn('k-divider', 'k-divider--label', className)}>{children}</div>
}
