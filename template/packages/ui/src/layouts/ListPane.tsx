import { useId, type ReactNode } from 'react'
import { cn } from '../foundations/cn'
import { KitLink } from '../foundations/KitProvider'

export type ListPaneProps = {
  title: string
  /** How many items there are in all, drawn beside the title. */
  count?: number
  className?: string
  /** The rows: one ListPaneItem each. */
  children: ReactNode
}

/** A titled list to pick one item from: the middle column of the list-and-detail layout. */
export function ListPane({ title, count, className, children }: ListPaneProps) {
  const titleId = useId()
  return (
    <section className={cn('k-list-pane', className)} aria-labelledby={titleId}>
      <div className="k-list-pane-head">
        <h2 id={titleId} className="k-pane-title">
          {title}
        </h2>
        {count !== undefined && <span className="k-help">{count}</span>}
      </div>
      <ul className="k-list-pane-list">{children}</ul>
    </section>
  )
}

export type ListPaneItemProps = {
  title: ReactNode
  /** A quieter second line, such as "Last visit 10:30". */
  detail?: ReactNode
  /** Drawn before the text, usually an Avatar. It is decoration: screen readers get the title. */
  avatar?: ReactNode
  /** Drawn at the far end, such as a time or a Badge. */
  meta?: ReactNode
  /** A link to the item's page. Leave out and pass `onSelect` to open the item in place. */
  href?: string
  onSelect?: () => void
  /** The item that is open in the detail column. */
  current?: boolean
  className?: string
}

/** One selectable row of a ListPane. */
export function ListPaneItem({ title, detail, avatar, meta, href, onSelect, current, className }: ListPaneItemProps) {
  const classes = cn('k-list-pane-item', current && 'k-list-pane-item--current')
  const content = (
    <>
      {avatar != null && (
        <span className="k-list-pane-avatar" aria-hidden="true">
          {avatar}
        </span>
      )}
      <span className="k-list-pane-text">
        <span className="k-list-pane-title">{title}</span>
        {detail != null && <span className="k-help">{detail}</span>}
      </span>
      {meta != null && <span className="k-help">{meta}</span>}
    </>
  )
  return (
    <li className={className}>
      {href !== undefined ? (
        <KitLink href={href} className={classes} aria-current={current ? 'page' : undefined} onClick={onSelect}>
          {content}
        </KitLink>
      ) : (
        <button type="button" className={classes} aria-current={current ? 'true' : undefined} onClick={onSelect}>
          {content}
        </button>
      )}
    </li>
  )
}
