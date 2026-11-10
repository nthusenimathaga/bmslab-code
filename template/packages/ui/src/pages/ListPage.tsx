import type { ReactNode } from 'react'
import { Card } from '../foundations/Card'
import { cn } from '../foundations/cn'
import { PageHeader } from '../layouts/PageHeader'
import { formatCount } from './links'

export type ListPageProps = {
  /** What the list holds: "Clients". It becomes the page's heading. */
  title: ReactNode
  /** How many records there are in all, written quietly after the title. */
  count?: number
  /** A quieter line under the title. */
  description?: ReactNode
  /** Buttons at the right end of the title row: "Import", "Add client". */
  actions?: ReactNode
  /** The row under the title: a `SearchInput`, which takes the spare width, then filters such as a `Select`. */
  toolbar?: ReactNode
  /** Names the toolbar for screen readers. */
  toolbarLabel?: string
  /** Set when there is nothing to list. `empty` is then drawn in place of the list. */
  isEmpty?: boolean
  /** What to show when the list is empty, usually an `EmptyState`. */
  empty?: ReactNode
  /** Drawn under the list, usually a `Pagination`. Left out while the list is empty. */
  pagination?: ReactNode
  className?: string
  /** The list itself: a `DataTable`, an `ItemList` or a grid of cards. */
  children?: ReactNode
}

/** A page that lists records: the title with its actions, search and filters, the list, then paging. */
export function ListPage({
  title,
  count,
  description,
  actions,
  toolbar,
  toolbarLabel = 'Search and filters',
  isEmpty = false,
  empty,
  pagination,
  className,
  children,
}: ListPageProps) {
  const showEmpty = isEmpty && empty != null
  return (
    <div className={cn('k-page-list', className)}>
      <PageHeader
        title={
          count === undefined ? (
            title
          ) : (
            <>
              {title} <span className="k-page-list-count">{formatCount(count)}</span>
            </>
          )
        }
        description={description}
        actions={actions}
      />
      {toolbar != null && (
        <div className="k-page-list-toolbar" role="group" aria-label={toolbarLabel}>
          {toolbar}
        </div>
      )}
      {showEmpty ? <Card padded={false}>{empty}</Card> : children}
      {pagination != null && !isEmpty && <div className="k-page-list-foot">{pagination}</div>}
    </div>
  )
}
