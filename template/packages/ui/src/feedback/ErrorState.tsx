import type { ReactNode } from 'react'
import { Button } from '../atoms/Button'
import { cn } from '../foundations/cn'
import { Icon } from '../foundations/Icon'

const defaults = {
  error: {
    icon: 'warning',
    title: 'Something went wrong',
    description: 'Please try again in a moment.',
  },
  offline: {
    icon: 'wifi-off',
    title: "You're offline",
    description: 'Check your connection and try again.',
  },
} as const

export type ErrorStateProps = {
  /** `offline` is for a lost connection. `error` is for anything else that went wrong. */
  variant?: 'error' | 'offline'
  title?: ReactNode
  /** What happened and what to do, in plain words. Only promise what the app really does. */
  description?: ReactNode
  /** Adds the retry button and is called when it is pressed. */
  onRetry?: () => void
  retryLabel?: string
  className?: string
}

/** Stands in for content that could not be loaded. Screen readers read it out as soon as it appears. */
export function ErrorState({
  variant = 'error',
  title = defaults[variant].title,
  description = defaults[variant].description,
  onRetry,
  retryLabel = 'Try again',
  className,
}: ErrorStateProps) {
  return (
    <div role="alert" className={cn('k-state', className)}>
      <span className="k-state-icon k-state-icon--danger">
        <Icon name={defaults[variant].icon} size={20} />
      </span>
      <h3 className="k-state-title">{title}</h3>
      {description != null && <p className="k-state-text">{description}</p>}
      {onRetry && (
        <Button variant="secondary" size="sm" className="k-state-action" onClick={onRetry}>
          {retryLabel}
        </Button>
      )}
    </div>
  )
}
