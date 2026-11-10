import { useId, type ReactNode } from 'react'
import { formatPhone } from '../formats/phone'
import { Card } from '../foundations/Card'
import { cn } from '../foundations/cn'
import { Icon } from '../foundations/Icon'
import type { OpeningHoursValue } from '../inputs/OpeningHours'
import { hoursLines } from './hours'
import { LinkButton } from './LinkButton'
import { phoneLink, whatsappLink } from './links'

export type BusinessHomeProps = {
  /** The business name. It is the heading unless `headline` is given, and it describes the photo. */
  name: string
  /** The big line of the hero, when it says more than the name: "Braids, silk press and natural hair care." */
  headline?: ReactNode
  /** A sentence or two under the headline: "Book online in a minute. Pay a deposit to hold your slot." */
  tagline?: ReactNode
  /** The small line above the headline: the area, today's hours. `openingStatus(hours)` writes the hours part. */
  eyebrow?: ReactNode
  /** A photo beside the hero text. Without one the text takes the full width. */
  image?: string
  /** Describes the photo for screen readers. The business name when left out. */
  imageAlt?: string
  /** Where the main button leads, such as the booking page. The button is left out without it. */
  primaryHref?: string
  primaryLabel?: string
  /** Where the second button leads. The WhatsApp chat when left out and `whatsapp` is given. */
  secondaryHref?: string
  /** The second button's text. `whatsappLabel` when left out. */
  secondaryLabel?: string

  /** The heading over the cards: "Services", or "Products" for a shop. */
  servicesTitle?: string
  /** The services or products, as `ServiceCard` or `ProductCard`: three across, fewer on a narrow screen. */
  children?: ReactNode

  contactTitle?: string
  /** The week's opening hours, as the `OpeningHours` input stores them. */
  hours?: OpeningHoursValue
  hoursTitle?: string
  /** The word for a day the business is closed. */
  closedLabel?: string
  detailsTitle?: string
  /** The number to call, as stored (+27821234567). */
  phone?: string
  /** The WhatsApp number, as stored. It becomes a link that opens the chat. */
  whatsapp?: string
  whatsappLabel?: string
  email?: string
  /** Where to find the business. Line breaks in a string are kept. */
  address?: ReactNode
  className?: string
}

/**
 * The business's public home page: a hero with what the business does and two actions, its
 * services or products, then its opening hours and how to reach it. The sections have the ids
 * `services` and `contact`, so links in the bar can jump to them with `#services` and `#contact`.
 */
export function BusinessHome({
  name,
  headline,
  tagline,
  eyebrow,
  image,
  imageAlt,
  primaryHref,
  primaryLabel = 'Book a slot',
  secondaryHref,
  secondaryLabel,
  servicesTitle = 'Services',
  children,
  contactTitle = 'Contact',
  hours,
  hoursTitle = 'Opening hours',
  closedLabel = 'Closed',
  detailsTitle = 'Contact details',
  phone,
  whatsapp,
  whatsappLabel = 'WhatsApp us',
  email,
  address,
  className,
}: BusinessHomeProps) {
  const servicesId = useId()
  const contactId = useId()
  const chat = whatsapp ? whatsappLink(whatsapp) : undefined
  const secondary = secondaryHref ?? chat
  const hasDetails = phone !== undefined || chat !== undefined || email !== undefined || address != null

  return (
    <div className={cn('k-home', className)}>
      <section className="k-home-hero">
        <div className="k-home-hero-text">
          {eyebrow != null && <p className="k-home-eyebrow">{eyebrow}</p>}
          <h1 className="k-display k-home-title">{headline ?? name}</h1>
          {tagline != null && <p className="k-home-tagline">{tagline}</p>}
          {(primaryHref !== undefined || secondary !== undefined) && (
            <div className="k-home-actions">
              {primaryHref !== undefined && (
                <LinkButton href={primaryHref} size="lg">
                  {primaryLabel}
                </LinkButton>
              )}
              {secondary !== undefined && (
                <LinkButton href={secondary} variant="secondary" size="lg">
                  {secondaryLabel ?? whatsappLabel}
                </LinkButton>
              )}
            </div>
          )}
        </div>
        {image && (
          <div className="k-home-media">
            <img src={image} alt={imageAlt ?? name} />
          </div>
        )}
      </section>

      {children != null && (
        <section id="services" className="k-home-section" aria-labelledby={servicesId}>
          <h2 id={servicesId} className="k-h2">
            {servicesTitle}
          </h2>
          <div className="k-home-grid">{children}</div>
        </section>
      )}

      {(hours || hasDetails) && (
        <section id="contact" className="k-home-section" aria-labelledby={contactId}>
          <h2 id={contactId} className="k-h2">
            {contactTitle}
          </h2>
          <div className="k-home-contact">
            {hours && (
              <Card>
                <h3 className="k-home-panel-title">{hoursTitle}</h3>
                <dl className="k-home-hours">
                  {hoursLines(hours, closedLabel).map((line) => (
                    <div key={line.days}>
                      <dt>{line.days}</dt>
                      <dd>{line.hours}</dd>
                    </div>
                  ))}
                </dl>
              </Card>
            )}
            {hasDetails && (
              <Card>
                <h3 className="k-home-panel-title">{detailsTitle}</h3>
                <ul className="k-home-details">
                  {phone !== undefined && (
                    <li>
                      <Icon name="phone" />
                      <a href={phoneLink(phone)}>{formatPhone(phone)}</a>
                    </li>
                  )}
                  {chat !== undefined && (
                    <li>
                      <Icon name="chat" />
                      <a href={chat}>{whatsappLabel}</a>
                    </li>
                  )}
                  {email !== undefined && (
                    <li>
                      <Icon name="mail" />
                      <a href={`mailto:${email}`}>{email}</a>
                    </li>
                  )}
                  {address != null && (
                    <li>
                      <Icon name="map-pin" />
                      <address className="k-home-address">{address}</address>
                    </li>
                  )}
                </ul>
              </Card>
            )}
          </div>
        </section>
      )}
    </div>
  )
}
