import type { FormEvent, ReactNode } from 'react'
import { Button } from '../atoms/Button'
import { cn } from '../foundations/cn'
import { KitLink } from '../foundations/KitProvider'
import { PageHeader } from '../layouts/PageHeader'

export type SettingsNavItem = {
  label: string
  /** The settings page this leads to. Leave out and pass `onSelect` to switch in place. */
  href?: string
  onSelect?: () => void
  /** Marks the page being shown. */
  current?: boolean
}

export type SettingsPageProps = {
  /** The page's heading: "Business details", or "Settings" when the page holds several sections. */
  title?: ReactNode
  /** A quieter line under the title. */
  description?: ReactNode
  /** The other settings pages, as a column on the left. On a phone it becomes a row above the page. */
  nav?: SettingsNavItem[]
  /** Names the navigation for screen readers. */
  navLabel?: string
  /** True once something has been changed and not yet saved. The save bar shows only then. */
  dirty?: boolean
  /** Called by the save button, and when Enter is pressed in a field while there are changes. */
  onSave?: () => void
  /** Called by the cancel button. Put the settings back as they were last saved. */
  onDiscard?: () => void
  /** Shows the save button as busy while the changes are sent. */
  saving?: boolean
  saveLabel?: string
  discardLabel?: string
  className?: string
  /** `SettingsSection` blocks. */
  children: ReactNode
}

/**
 * A settings page: navigation between the settings pages, the sections of this one, and a bar to
 * save or cancel that appears once something has changed and stays in view while the page scrolls.
 */
export function SettingsPage({
  title = 'Settings',
  description,
  nav,
  navLabel = 'Settings',
  dirty = false,
  onSave,
  onDiscard,
  saving = false,
  saveLabel = 'Save changes',
  discardLabel = 'Cancel',
  className,
  children,
}: SettingsPageProps) {
  function save(event: FormEvent) {
    event.preventDefault()
    if (dirty && !saving) onSave?.()
  }

  return (
    <div className={cn('k-settings', className)}>
      <div className="k-settings-layout">
        {nav && nav.length > 0 && (
          <nav className="k-settings-nav" aria-label={navLabel}>
            <ul>
              {nav.map((item) => {
                const classes = cn('k-nav-a', item.current && 'k-nav-a--current')
                return (
                  <li key={item.label}>
                    {item.href !== undefined ? (
                      <KitLink
                        href={item.href}
                        className={classes}
                        aria-current={item.current ? 'page' : undefined}
                        onClick={item.onSelect}
                      >
                        {item.label}
                      </KitLink>
                    ) : (
                      <button
                        type="button"
                        className={classes}
                        aria-current={item.current ? 'true' : undefined}
                        onClick={item.onSelect}
                      >
                        {item.label}
                      </button>
                    )}
                  </li>
                )
              })}
            </ul>
          </nav>
        )}

        <form className="k-settings-main" onSubmit={save}>
          <PageHeader title={title} description={description} />
          {children}
          {dirty && (
            <div className="k-settings-save">
              <Button variant="secondary" disabled={saving} onClick={onDiscard}>
                {discardLabel}
              </Button>
              <Button type="submit" loading={saving}>
                {saveLabel}
              </Button>
            </div>
          )}
        </form>
      </div>
    </div>
  )
}
