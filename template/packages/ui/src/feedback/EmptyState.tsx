import type { ReactNode } from 'react'
import { cn } from '../foundations/cn'
import { Icon } from '../foundations/Icon'
import type { IconName } from '../foundations/icons'
import { ActionButton, type FeedbackAction } from './ActionButton'

export type EmptyStateProps = {
  /**
   * `default` is for a list nothing has been added to yet: its action is the main button.
   * `search` is for a search or filter that found nothing: the search icon and a quieter button.
   */
  variant?: 'default' | 'search'
  /** The icon in the circle. Pick one that stands for what is missing, such as `calendar` for bookings. */
  icon?: IconName
  title: ReactNode
  /** One sentence on what to do next. */
  description?: ReactNode
  /** The way forward: "Copy booking link", "Clear filters". With an `href` it is a link to another page. */
  action?: FeedbackAction
  className?: string
}

/** Stands in for a list or a page that has nothing to show, and says what to do about it. */
export function EmptyState({
  variant = 'default',
  icon = variant === 'search' ? 'search' : undefined,
  title,
  description,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div className={cn('k-state', className)}>
      {icon && (
        <span className="k-state-icon">
          <Icon name={icon} size={20} />
        </span>
      )}
      <h3 className="k-state-title">{title}</h3>
      {description != null && <p className="k-state-text">{description}</p>}
      {action && (
        <ActionButton
          action={action}
          variant={variant === 'search' ? 'secondary' : 'primary'}
          className="k-state-action"
        />
      )}
    </div>
  )
}
