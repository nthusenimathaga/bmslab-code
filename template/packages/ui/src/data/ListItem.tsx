import type { ReactNode } from 'react'
import { cn } from '../foundations/cn'
import { TitleLink } from './TitleLink'

export type ListItemProps = {
  title: ReactNode
  /** A quieter second line: a role, an email address. */
  subtitle?: ReactNode
  /**
   * What comes before the text: an `<Avatar>` or an `<Icon>`. It is decoration beside the title,
   * so screen readers skip it.
   */
  leading?: ReactNode
  /** What sits at the far end: a short status such as "Online", a badge or a button. */
  trailing?: ReactNode
  /** Makes the whole row a link. */
  href?: string
  /** `lg` is the bigger row that heads a record, above a `DescriptionList`. */
  size?: 'md' | 'lg'
  /** `li` inside an `ItemList`; `div` when the row stands alone, such as at the top of a card. */
  as?: 'li' | 'div'
  className?: string
}

/** One row of a list: something in front, a title with a second line, and something at the end. */
export function ListItem({
  title,
  subtitle,
  leading,
  trailing,
  href,
  size = 'md',
  as: Tag = 'li',
  className,
}: ListItemProps) {
  return (
    <Tag className={cn('k-item', size === 'lg' && 'k-item--lg', href !== undefined && 'k-linked', className)}>
      {leading != null && (
        <span className="k-item-lead" aria-hidden="true">
          {leading}
        </span>
      )}
      <span className="k-item-text">
        <span className="k-item-title">
          <TitleLink href={href}>{title}</TitleLink>
        </span>
        {subtitle != null && <span className="k-item-sub">{subtitle}</span>}
      </span>
      {trailing != null && <span className="k-item-end k-above">{trailing}</span>}
    </Tag>
  )
}

export type ItemListProps = {
  /** `ListItem` rows. */
  children: ReactNode
  /** Names the list for screen readers: "Staff". */
  'aria-label'?: string
  className?: string
}

/** A card that holds `ListItem` rows, with a line between them. */
export function ItemList({ children, className, ...rest }: ItemListProps) {
  return (
    <ul {...rest} className={cn('k-card', 'k-list', className)}>
      {children}
    </ul>
  )
}
