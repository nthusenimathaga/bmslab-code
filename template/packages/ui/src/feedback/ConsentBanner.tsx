import { useId, type ReactNode } from 'react'
import { Button } from '../atoms/Button'
import { cn } from '../foundations/cn'
import { KitLink } from '../foundations/KitProvider'

export type ConsentBannerProps = {
  /** The visitor agrees to everything the message describes. */
  onAccept: () => void
  /** The visitor agrees only to what the service cannot run without. */
  onEssential: () => void
  title?: ReactNode
  /** The sentence that says what the details are used for. */
  message?: ReactNode
  /** The page with the privacy notice. Without it the link is left out. */
  privacyHref?: string
  privacyLabel?: string
  acceptLabel?: string
  essentialLabel?: string
  /** `fixed` pins the banner to the bottom of the screen. `inline` leaves it where it is placed. */
  position?: 'fixed' | 'inline'
  className?: string
}

/**
 * Asks for consent to use personal information, as POPIA requires. It only asks: the app records
 * the answer and stops drawing the banner once there is one.
 */
export function ConsentBanner({
  onAccept,
  onEssential,
  title = 'Your information',
  message = 'We use your details only to manage bookings and send reminders.',
  privacyHref,
  privacyLabel = 'Privacy notice',
  acceptLabel = 'Accept',
  essentialLabel = 'Only essential',
  position = 'fixed',
  className,
}: ConsentBannerProps) {
  const titleId = useId()
  return (
    <section
      className={cn('k-consent', position === 'fixed' && 'k-consent--fixed', className)}
      aria-labelledby={titleId}
    >
      <p className="k-consent-title" id={titleId}>
        {title}
      </p>
      <p className="k-consent-text">
        {message}
        {privacyHref !== undefined && (
          <>
            {' '}
            <KitLink href={privacyHref}>{privacyLabel}</KitLink>
          </>
        )}
      </p>
      <div className="k-consent-actions">
        <Button size="sm" onClick={onAccept}>
          {acceptLabel}
        </Button>
        <Button variant="secondary" size="sm" onClick={onEssential}>
          {essentialLabel}
        </Button>
      </div>
    </section>
  )
}
