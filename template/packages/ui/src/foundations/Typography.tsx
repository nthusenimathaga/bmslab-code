import type { ReactNode } from 'react'
import { cn } from './cn'

type HeadingLevel = 'display' | 1 | 2 | 3

const headingTag = { display: 'h1', 1: 'h1', 2: 'h2', 3: 'h3' } as const
const headingClass = { display: 'k-display', 1: 'k-h1', 2: 'k-h2', 3: 'k-h3' } as const

export type HeadingProps = {
  /** Display 32, 1 = 24, 2 = 18, 3 = 16 pixels. */
  level?: HeadingLevel
  /** The HTML element, when the visual size and the document outline differ. */
  as?: 'h1' | 'h2' | 'h3' | 'h4' | 'p'
  id?: string
  className?: string
  children: ReactNode
}

export function Heading({ level = 1, as, id, className, children }: HeadingProps) {
  const Tag = as ?? headingTag[level]
  return (
    <Tag id={id} className={cn(headingClass[level], className)}>
      {children}
    </Tag>
  )
}

export type TextProps = {
  /** Body is 14 pixels, small is 12. */
  size?: 'body' | 'small'
  tone?: 'default' | 'muted' | 'success' | 'warning' | 'danger'
  as?: 'p' | 'span' | 'div'
  className?: string
  children: ReactNode
}

export function Text({ size = 'body', tone = 'default', as: Tag = 'p', className, children }: TextProps) {
  return (
    <Tag
      className={cn(
        'k-text',
        size === 'small' && 'k-text--small',
        tone !== 'default' && `k-text--${tone}`,
        className,
      )}
    >
      {children}
    </Tag>
  )
}
