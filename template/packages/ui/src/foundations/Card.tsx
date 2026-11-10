import type { ReactNode } from 'react'
import { cn } from './cn'

export type CardProps = {
  /** Inner padding of 16 pixels. Turn off when the content draws its own edges, such as a table. */
  padded?: boolean
  /** A soft shadow instead of a border. */
  raised?: boolean
  as?: 'div' | 'section' | 'article' | 'li'
  className?: string
  children: ReactNode
}

/** A bordered panel: the kit's one surface for grouping content. */
export function Card({ padded = true, raised = false, as: Tag = 'div', className, children }: CardProps) {
  return (
    <Tag className={cn('k-card', padded && 'k-card--pad', raised && 'k-card--raised', className)}>{children}</Tag>
  )
}

/** Text that only screen readers get. */
export function VisuallyHidden({ children }: { children: ReactNode }) {
  return <span className="k-sr">{children}</span>
}
