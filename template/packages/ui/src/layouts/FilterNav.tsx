import { useId, type ReactNode } from 'react'
import { cn } from '../foundations/cn'
import { KitLink } from '../foundations/KitProvider'

export type FilterNavItem = {
  label: string
  /** A link to the filtered page. Leave out and pass `onSelect` to filter in place. */
  href?: string
  onSelect?: () => void
  /** How many things the filter holds, drawn at the end of the row. 0 is drawn too. */
  count?: number
  current?: boolean
}

export type FilterNavProps = {
  title: string
  /** A search box under the title, usually a SearchInput. */
  search?: ReactNode
  items: FilterNavItem[]
  className?: string
}

/** A column of filters with counts: what the icon rail layout shows in its second column. */
export function FilterNav({ title, search, items, className }: FilterNavProps) {
  const titleId = useId()
  return (
    <nav className={cn('k-filter-nav', className)} aria-labelledby={titleId}>
      <h2 id={titleId} className="k-pane-title">
        {title}
      </h2>
      {search}
      <ul className="k-filter-nav-list">
        {items.map((item) => {
          const classes = cn('k-nav-a', item.current && 'k-nav-a--current')
          const content = (
            <>
              {item.label}
              {item.count !== undefined && <span className="k-nav-count">{item.count}</span>}
            </>
          )
          return (
            <li key={item.label}>
              {item.href !== undefined ? (
                <KitLink
                  href={item.href}
                  className={classes}
                  aria-current={item.current ? 'page' : undefined}
                  onClick={item.onSelect}
                >
                  {content}
                </KitLink>
              ) : (
                <button
                  type="button"
                  className={classes}
                  aria-current={item.current ? 'true' : undefined}
                  onClick={item.onSelect}
                >
                  {content}
                </button>
              )}
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
