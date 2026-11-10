import type { ReactNode } from 'react'
import { formatRand } from '../formats'
import { cn } from '../foundations/cn'
import { Icon } from '../foundations/Icon'
import { formatDuration } from './duration'
import { TitleLink } from './TitleLink'

export type ServiceCardProps = {
  name: string
  /** What the client pays, in cents, VAT included. Cents are only written when there are any. */
  price: number
  /** A sentence or two: what is included, the deposit. */
  description?: ReactNode
  /** How long it takes, in minutes. Written as "4 h" or "1 h 30 min". */
  duration?: number
  /** Makes the whole card a link to the service's page. */
  href?: string
  /** The button at the end, such as `<Button variant="secondary" size="sm">Book</Button>`. */
  action?: ReactNode
  className?: string
}

/** A bookable service: name and price, a short description, how long it takes and one action. */
export function ServiceCard({ name, price, description, duration, href, action, className }: ServiceCardProps) {
  return (
    <div className={cn('k-card', 'k-service', href !== undefined && 'k-linked', className)}>
      <div className="k-service-head">
        <span className="k-service-name">
          <TitleLink href={href}>{name}</TitleLink>
        </span>
        <span className="k-price">{formatRand(price, { showCents: price % 100 !== 0 })}</span>
      </div>
      {description != null && <p className="k-service-text">{description}</p>}
      {(duration !== undefined || action != null) && (
        <div className="k-service-foot">
          {duration !== undefined && (
            <span className="k-service-time">
              <Icon name="clock" size={14} />
              <span className="k-sr">Takes </span>
              {formatDuration(duration)}
            </span>
          )}
          <span className="k-gap" />
          {action != null && <span className="k-above">{action}</span>}
        </div>
      )}
    </div>
  )
}
