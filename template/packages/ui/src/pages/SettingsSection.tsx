import { useId, type ReactNode } from 'react'
import { cn } from '../foundations/cn'

export type SettingsSectionProps = {
  /** The section's heading: "Bookings". Leave out on a page with one section, whose title already says it. */
  title?: ReactNode
  /** A sentence under the heading on what these settings are for. */
  description?: ReactNode
  /** Form fields drawn in two columns above the rows, such as the trading name. They stack on a phone. */
  fields?: ReactNode
  /** Names the section for screen readers when it has no title. */
  'aria-label'?: string
  className?: string
  /** `SettingsRow` rows. They are drawn as one bordered group with a line between them. */
  children?: ReactNode
}

/** One group of settings on a `SettingsPage`: a heading, a description, fields and rows. */
export function SettingsSection({
  title,
  description,
  fields,
  'aria-label': label,
  className,
  children,
}: SettingsSectionProps) {
  const titleId = useId()
  return (
    <section
      className={cn('k-settings-section', className)}
      aria-labelledby={title != null ? titleId : undefined}
      aria-label={title != null ? undefined : label}
    >
      {(title != null || description != null) && (
        <div>
          {title != null && (
            <h2 id={titleId} className="k-settings-section-title">
              {title}
            </h2>
          )}
          {description != null && <p className="k-settings-section-desc">{description}</p>}
        </div>
      )}
      {fields != null && <div className="k-settings-fields">{fields}</div>}
      {children != null && <div className="k-settings-rows">{children}</div>}
    </section>
  )
}
