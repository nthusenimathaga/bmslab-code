import { cn } from './cn'
import { icons, type IconName } from './icons'

export type IconProps = {
  name: IconName
  /** Width and height in pixels. */
  size?: number
  /** Read aloud by screen readers. Leave out when the icon sits beside text that says the same. */
  label?: string
  className?: string
}

export function Icon({ name, size = 16, label, className }: IconProps) {
  return (
    <svg
      className={cn('k-ico', className)}
      style={{ width: size, height: size }}
      viewBox="0 0 24 24"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <path d={icons[name]} />
    </svg>
  )
}
