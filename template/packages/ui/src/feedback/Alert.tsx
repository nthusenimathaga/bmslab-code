import type { ComponentProps, ReactNode } from 'react'
import { cn } from '../foundations/cn'
import { Icon } from '../foundations/Icon'
import type { IconName } from '../foundations/icons'
import { KitLink } from '../foundations/KitProvider'
import type { FeedbackAction } from './ActionButton'

export type AlertTone = 'info' | 'success' | 'warning' | 'danger'

const toneIcon: Record<AlertTone, IconName> = {
  info: 'info',
  success: 'check',
  warning: 'warning',
  danger: 'x-circle',
}

export type AlertProps = Omit<ComponentProps<'div'>, 'title'> & {
  tone?: AlertTone
  /** A bold first line. The children follow it as the detail. */
  title?: ReactNode
  /** A text link under the message: "Buy credits", "Try another card". */
  action?: FeedbackAction
  /** Adds the close button and is called when it is pressed. The parent then stops drawing the alert. */
  onDismiss?: () => void
  /** What the close button is called. */
  dismissLabel?: string
}

/**
 * A message that stays on the page, about the page: a warning, a result, a notice.
 * Warning and danger are read out at once by screen readers; info and success wait their turn.
 */
export function Alert({
  tone = 'info',
  title,
  action,
  onDismiss,
  dismissLabel = 'Dismiss',
  className,
  children,
  ...rest
}: AlertProps) {
  const urgent = tone === 'warning' || tone === 'danger'
  return (
    <div role={urgent ? 'alert' : 'status'} {...rest} className={cn('k-alert', `k-alert--${tone}`, className)}>
      <Icon name={toneIcon[tone]} />
      <div className="k-alert-body">
        {title != null && <strong className="k-alert-title">{title}</strong>}
        {children}
        {action &&
          (action.href !== undefined ? (
            <KitLink href={action.href} className="k-alert-action" onClick={action.onAction}>
              {action.label}
            </KitLink>
          ) : (
            <button type="button" className="k-alert-action" onClick={action.onAction}>
              {action.label}
            </button>
          ))}
      </div>
      {onDismiss && (
        <button type="button" className="k-alert-close" aria-label={dismissLabel} onClick={onDismiss}>
          <Icon name="x" />
        </button>
      )}
    </div>
  )
}
