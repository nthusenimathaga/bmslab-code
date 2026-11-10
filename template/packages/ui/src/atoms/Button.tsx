import type { ComponentProps, MouseEvent, ReactNode } from 'react'
import { cn } from '../foundations/cn'
import { Icon } from '../foundations/Icon'
import type { IconName } from '../foundations/icons'
import { KitLink } from '../foundations/KitProvider'

type ButtonStyleProps = {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'link'
  size?: 'sm' | 'md' | 'lg'
  /** An icon before the label, or the whole button when `iconOnly` is set. */
  icon?: IconName
  /** Shows a spinner, marks the button busy and ignores clicks until it is turned off. */
  loading?: boolean
  className?: string
  children?: ReactNode
}

/** A button that is only an icon has no text to read out, so it must be given a name. */
type IconOnlyProps = { iconOnly: true; icon: IconName; 'aria-label': string } | { iconOnly?: false }

type AsButton = { href?: undefined } & Omit<ComponentProps<'button'>, 'children' | 'className'>
/** With `href` the same look is drawn on a link. */
type AsLink = { href: string } & Omit<ComponentProps<'a'>, 'children' | 'className' | 'href'>

export type ButtonProps = ButtonStyleProps & IconOnlyProps & (AsButton | AsLink)

function ignoreClick(event: MouseEvent) {
  event.preventDefault()
}

export function Button({
  variant = 'primary',
  size = 'md',
  icon,
  iconOnly = false,
  loading = false,
  className,
  children,
  ...rest
}: ButtonProps) {
  const classes = cn(
    'k-btn',
    `k-btn--${variant}`,
    size !== 'md' && `k-btn--${size}`,
    iconOnly && 'k-btn--icon',
    className,
  )
  const content = (
    <>
      {loading ? <span className="k-spin" aria-hidden="true" /> : icon ? <Icon name={icon} /> : null}
      {!iconOnly && children}
    </>
  )
  // A busy button keeps its place in the tab order but does nothing, so a form is not sent twice.
  const busy = loading ? ({ 'aria-busy': true, 'aria-disabled': true } as const) : undefined

  if (rest.href !== undefined) {
    const { onClick, ...link } = rest
    // A page of this app goes through the app's router, so the click does not reload it.
    if (/^\/(?!\/)/.test(link.href) && !link.target && !link.download && !loading) {
      return (
        <KitLink href={link.href} className={classes} aria-label={link['aria-label']}>
          {content}
        </KitLink>
      )
    }
    return (
      <a {...link} {...busy} className={classes} onClick={loading ? ignoreClick : onClick}>
        {content}
      </a>
    )
  }

  const { type = 'button', onClick, ...button } = rest
  return (
    <button {...button} {...busy} type={type} className={classes} onClick={loading ? ignoreClick : onClick}>
      {content}
    </button>
  )
}

export type ButtonGroupProps = Omit<ComponentProps<'div'>, 'role'>

/**
 * Joins buttons into one strip, for a short set of choices such as Day, Week, Month.
 * Use secondary buttons, name the group with `aria-label`, and set `aria-pressed` on each button:
 * the pressed one is drawn as the current choice.
 */
export function ButtonGroup({ className, children, ...rest }: ButtonGroupProps) {
  return (
    <div {...rest} role="group" className={cn('k-btn-group', className)}>
      {children}
    </div>
  )
}
