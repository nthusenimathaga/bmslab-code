import type { ReactNode } from 'react'
import { Button } from '../atoms/Button'
import { formatPhone } from '../formats/phone'
import { cn } from '../foundations/cn'
import { Icon } from '../foundations/Icon'
import { phoneLink, whatsappLink } from './links'

export type MaintenanceProps = {
  title?: ReactNode
  /** When the app will be back, as a time: "14:00". It is written into the description. */
  backBy?: string
  /** What is happening and what it means for people. Left out, it is the board's text with `backBy` in it. */
  description?: ReactNode
  /** The WhatsApp number to message meanwhile, as stored (+27821234567). */
  whatsapp?: string
  whatsappLabel?: string
  /** The number to call meanwhile, as stored. */
  phone?: string
  /** The call button's text. "Call" and the number when left out. */
  callLabel?: string
  className?: string
}

/** The page shown while the app is down for planned work: back shortly, and how to reach the business meanwhile. */
export function Maintenance({
  title = 'Back shortly',
  backBy,
  description = `We're making a few updates and will be back ${
    backBy ? `by ${backBy}` : 'shortly'
  }. Existing bookings are safe.`,
  whatsapp,
  whatsappLabel = 'Message us on WhatsApp',
  phone,
  callLabel = phone ? `Call ${formatPhone(phone)}` : undefined,
  className,
}: MaintenanceProps) {
  return (
    <div className={cn('k-page-message', className)}>
      <span className="k-state-icon">
        <Icon name="wrench" size={20} />
      </span>
      <h1 className="k-h1">{title}</h1>
      {description != null && <p className="k-page-message-text">{description}</p>}
      {(whatsapp !== undefined || phone !== undefined) && (
        <div className="k-page-message-actions">
          {whatsapp !== undefined && (
            <Button variant="secondary" href={whatsappLink(whatsapp)}>
              {whatsappLabel}
            </Button>
          )}
          {phone !== undefined && (
            <Button variant="secondary" href={phoneLink(phone)}>
              {callLabel}
            </Button>
          )}
        </div>
      )}
    </div>
  )
}
