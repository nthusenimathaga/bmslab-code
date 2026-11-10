import type { ReactNode } from 'react'
import { Button } from '../atoms/Button'
import { cn } from '../foundations/cn'
import { Icon } from '../foundations/Icon'
import type { IconName } from '../foundations/icons'
import { KitLink } from '../foundations/KitProvider'
import { isAppLink } from './links'

type LinkButtonProps = {
  href: string
  variant?: 'primary' | 'secondary'
  size?: 'md' | 'lg'
  icon?: IconName
  className?: string
  children: ReactNode
}

/**
 * A link drawn as a button. A page of the app goes through the app's router; anything else
 * (WhatsApp, a phone number, a jump within the page) is a plain link. Kept inside the pages group.
 */
export function LinkButton({ href, variant = 'primary', size = 'md', icon, className, children }: LinkButtonProps) {
  if (!isAppLink(href)) {
    return (
      <Button href={href} variant={variant} size={size} icon={icon} className={className}>
        {children}
      </Button>
    )
  }
  return (
    <KitLink
      href={href}
      className={cn('k-btn', `k-btn--${variant}`, size !== 'md' && `k-btn--${size}`, className)}
    >
      {icon && <Icon name={icon} />}
      {children}
    </KitLink>
  )
}
