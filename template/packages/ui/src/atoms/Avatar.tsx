import { useState, type ReactNode } from 'react'
import { cn } from '../foundations/cn'
import { Icon } from '../foundations/Icon'
import { initials } from './initials'

export type AvatarSize = 'sm' | 'md' | 'lg'

export type AvatarProps = {
  /** The person's full name. Their initials are drawn from it, and it is what screen readers say. */
  name: string
  /** A photo. The initials show until it loads, and stay if it fails. */
  src?: string
  /** 24, 32 or 44 pixels. */
  size?: AvatarSize
  /** Writes the name beside the circle. */
  showName?: boolean
  /** A second, quieter line under the name, such as an email address. Also writes the name. */
  detail?: ReactNode
  className?: string
}

/** A person as a circle with their initials or photo, optionally with their name beside it. */
export function Avatar({ name, src, size = 'md', showName = false, detail, className }: AvatarProps) {
  // Remember which photo failed, so a new `src` gets its own try.
  const [failedSrc, setFailedSrc] = useState<string>()
  const withText = showName || detail != null
  const letters = initials(name)

  const circle = (
    <span
      className={cn('k-avatar', size !== 'md' && `k-avatar--${size}`, !withText && className)}
      // Beside the written name the circle adds nothing for a screen reader.
      role={withText ? undefined : 'img'}
      aria-label={withText ? undefined : name}
      aria-hidden={withText ? true : undefined}
    >
      {src && src !== failedSrc ? (
        <img src={src} alt="" onError={() => setFailedSrc(src)} />
      ) : (
        letters || <Icon name="user" size={size === 'sm' ? 12 : 16} />
      )}
    </span>
  )

  if (!withText) return circle
  return (
    <span className={cn('k-avatar-row', className)}>
      {circle}
      <span>
        <span className="k-avatar-name">{name}</span>
        {detail != null && <span className="k-help">{detail}</span>}
      </span>
    </span>
  )
}

export type AvatarGroupProps = {
  people: { name: string; src?: string }[]
  /** How many circles to draw before the rest are folded into "+3". */
  max?: number
  /** The full number of people, when `people` holds only some of them. */
  total?: number
  size?: AvatarSize
  /** What the group is, for screen readers: "Staff on this booking". */
  'aria-label'?: string
  className?: string
}

/** A row of overlapping avatars with a count of the ones that did not fit. */
export function AvatarGroup({ people, max = 3, total, size = 'md', className, ...rest }: AvatarGroupProps) {
  const shown = people.slice(0, max)
  const more = Math.max(total ?? people.length, people.length) - shown.length

  return (
    <span {...rest} role="group" className={cn('k-avatars', className)}>
      {shown.map((person, index) => (
        <Avatar key={`${index}-${person.name}`} name={person.name} src={person.src} size={size} />
      ))}
      {more > 0 && (
        <span className={cn('k-avatar', 'k-avatar--more', size !== 'md' && `k-avatar--${size}`)}>
          +{more}
          <span className="k-sr"> more</span>
        </span>
      )}
    </span>
  )
}
