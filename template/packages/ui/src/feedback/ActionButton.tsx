import { Button } from '../atoms/Button'
import { cn } from '../foundations/cn'
import { KitLink } from '../foundations/KitProvider'

/**
 * One thing a person can do from a message: a label with what happens on a press, or with the page it
 * leads to. An `href` goes through the app's router.
 */
export type FeedbackAction = { label: string } & (
  | { onAction: () => void; href?: undefined }
  | { href: string; onAction?: () => void }
)

type ActionButtonProps = {
  action: FeedbackAction
  variant: 'primary' | 'secondary'
  className?: string
}

/** A small button for an action. With an `href` it is a link that looks the same. */
export function ActionButton({ action, variant, className }: ActionButtonProps) {
  if (action.href !== undefined) {
    return (
      <KitLink
        href={action.href}
        className={cn('k-btn', `k-btn--${variant}`, 'k-btn--sm', className)}
        onClick={action.onAction}
      >
        {action.label}
      </KitLink>
    )
  }
  return (
    <Button variant={variant} size="sm" className={className} onClick={action.onAction}>
      {action.label}
    </Button>
  )
}
