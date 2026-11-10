import { cn } from '../foundations/cn'
import { Icon } from '../foundations/Icon'
import { pageItems, pageSummary } from './pageItems'

export type PaginationProps = {
  /** The page being shown, counting from 1. */
  page: number
  pageCount: number
  onPageChange: (page: number) => void
  /** How many items there are in all. With `pageSize` it adds the note beside the buttons: "21–40 of 92". */
  total?: number
  /** How many items a page holds. */
  pageSize?: number
  'aria-label'?: string
  className?: string
}

/** Moves through a long list a page at a time. Past seven pages, the ones far from the current page are left out. */
export function Pagination({
  page,
  pageCount,
  onPageChange,
  total,
  pageSize,
  'aria-label': label = 'Pages',
  className,
}: PaginationProps) {
  return (
    <nav aria-label={label} className={cn('k-pagination', className)}>
      {total !== undefined && pageSize !== undefined && (
        <span className="k-pagination-note">{pageSummary(page, pageSize, total)}</span>
      )}
      <span className="k-pages">
        <button
          type="button"
          className="k-page"
          aria-label="Previous page"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          <Icon name="chevron-left" />
        </button>
        {pageItems(page, pageCount).map((item, index) =>
          item === 'gap' ? (
            <span key={`gap-${index}`} className="k-page k-page--gap" aria-hidden="true">
              …
            </span>
          ) : (
            <button
              key={item}
              type="button"
              className="k-page"
              aria-label={`Page ${item}`}
              aria-current={item === page ? 'page' : undefined}
              onClick={() => onPageChange(item)}
            >
              {item}
            </button>
          ),
        )}
        <button
          type="button"
          className="k-page"
          aria-label="Next page"
          disabled={page >= pageCount}
          onClick={() => onPageChange(page + 1)}
        >
          <Icon name="chevron" />
        </button>
      </span>
    </nav>
  )
}
