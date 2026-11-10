import type { ComponentProps } from 'react'
import { cn } from '../foundations/cn'
import { Icon } from '../foundations/Icon'

export type TagProps = ComponentProps<'span'> & {
  /** Adds the remove button and is called when it is pressed. Leave out for a tag that cannot be removed. */
  onRemove?: () => void
  /** What the remove button is called. Defaults to "Remove" plus the tag's text. */
  removeLabel?: string
}

/** A small label for a thing an item has or belongs to: a service, an area, a filter. */
export function Tag({ onRemove, removeLabel, className, children, ...rest }: TagProps) {
  const text = typeof children === 'string' || typeof children === 'number' ? ` ${children}` : ''
  return (
    <span {...rest} className={cn('k-tag', !onRemove && 'k-tag--fixed', className)}>
      {children}
      {onRemove && (
        <button type="button" aria-label={removeLabel ?? `Remove${text}`} onClick={onRemove}>
          <Icon name="x" size={12} />
        </button>
      )}
    </span>
  )
}
