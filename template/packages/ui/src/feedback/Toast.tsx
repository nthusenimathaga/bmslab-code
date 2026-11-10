import type { ComponentProps, ReactNode } from 'react'
import { cn } from '../foundations/cn'
import { Icon } from '../foundations/Icon'
import type { IconName } from '../foundations/icons'

/** Neutral has no icon. The others put their icon before the message. */
export type ToastTone = 'neutral' | 'success' | 'warning' | 'danger' | 'info'

const toneIcon: Record<ToastTone, IconName | undefined> = {
  neutral: undefined,
  success: 'check',
  warning: 'warning',
  danger: 'x-circle',
  info: 'info',
}

/** The one button a toast can carry, such as Undo. */
export type ToastAction = { label: string; onAction: () => void }

export type ToastProps = Omit<ComponentProps<'div'>, 'children'> & {
  message: ReactNode
  tone?: ToastTone
  action?: ToastAction
  /** Adds a close button and is called when it is pressed. */
  onDismiss?: () => void
}

/**
 * The toast itself, drawn where it is placed. To show one from anywhere in the app, call `toast()`
 * from `useToast()` instead: that puts it at the bottom of the screen and takes it away again.
 */
export function Toast({ message, tone = 'neutral', action, onDismiss, className, ...rest }: ToastProps) {
  const icon = toneIcon[tone]
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      {...rest}
      className={cn('k-toast', tone !== 'neutral' && `k-toast--${tone}`, className)}
    >
      {icon && <Icon name={icon} />}
      <span className="k-toast-message">{message}</span>
      {action && (
        <button type="button" onClick={action.onAction}>
          {action.label}
        </button>
      )}
      {onDismiss && (
        <button type="button" className="k-toast-close" aria-label="Dismiss" onClick={onDismiss}>
          <Icon name="x" />
        </button>
      )}
    </div>
  )
}
