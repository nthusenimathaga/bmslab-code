import { useId, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react'
import { Button } from '../atoms/Button'
import { Checkbox } from '../atoms/Checkbox'
import { SearchInput } from '../atoms/SearchInput'
import { Skeleton } from '../atoms/Skeleton'
import { DropdownMenu, type MenuItem } from '../feedback'
import { cn } from '../foundations/cn'
import { nextSort, sortRows, type DataTableSort } from './tableSort'

/** What `rowKey` returns: the value that tells one row from another, usually its id. */
export type RowKey = string | number

export type DataTableColumn<Row> = {
  /** Names the column, for sorting and as the React key. Also the row field shown when `cell` is left out. */
  key: string
  header: ReactNode
  /** What the cell shows. Left out, the row's field named by `key` is written as text. */
  cell?: (row: Row) => ReactNode
  /** Makes the column sortable: the value its rows are ordered by, such as cents or an ISO date. */
  sortValue?: (row: Row) => string | number
  /** `end` puts the column on the right, for amounts. */
  align?: 'start' | 'end'
  /** A number is pixels; a string is any CSS width. */
  width?: number | string
  /** Marks this column's cell as the heading of its row, so screen readers name the row by it. */
  rowHeader?: boolean
}

export type DataTableSearch<Row> = {
  /** The text of a row that the search looks through. */
  text: (row: Row) => string
  /** Shown in the empty box, and read out as its name: "Search invoices". */
  placeholder?: string
}

export type DataTableProps<Row> = {
  rows: Row[]
  rowKey: (row: Row) => RowKey
  columns: DataTableColumn<Row>[]
  /** Names the table for screen readers: "Invoices". It is not drawn. */
  caption: string
  /** How a row is named in "Select …" and "More for …": its invoice number, a person's name. */
  rowLabel?: (row: Row) => string

  /** Adds a checkbox to every row and one in the header that picks them all. */
  selectable?: boolean
  /** The keys of the picked rows. Pass it, with `onSelectedChange`, to hold the selection yourself. */
  selected?: RowKey[]
  defaultSelected?: RowKey[]
  onSelectedChange?: (selected: RowKey[]) => void

  /** The current sort. Pass it, with `onSortChange`, to hold the sort yourself; null is unsorted. */
  sort?: DataTableSort | null
  defaultSort?: DataTableSort
  onSortChange?: (sort: DataTableSort) => void

  /** Draws a search box in the toolbar that keeps the rows whose text holds what was typed. */
  search?: DataTableSearch<Row>
  /** Filters and other controls at the start of the toolbar, after the search box. */
  toolbar?: ReactNode
  /** Buttons at the far end of the toolbar, such as "New invoice". */
  actions?: ReactNode
  /** Buttons for the picked rows. While any row is picked they take the toolbar's place. */
  bulkActions?: (selectedRows: Row[]) => ReactNode
  /** The items of the three-dot menu at the end of each row. */
  rowMenu?: (row: Row) => MenuItem[]
  /** Makes rows clickable, such as to open the record. Enter does the same on a focused row. */
  onRowClick?: (row: Row) => void

  /** Shown in place of the rows when there are none. */
  empty?: ReactNode
  /** Shows placeholder rows while the data is fetched. */
  loading?: boolean
  /** A strip under the table, such as a row count and paging buttons. */
  footer?: ReactNode
  className?: string
}

const sortLabel = { asc: 'ascending', desc: 'descending' } as const
const sortArrow = { asc: '↑', desc: '↓' } as const
const skeletonWidths = ['70%', '45%', '85%']
const skeletonRows = [0, 1, 2, 3, 4]

/** A click that landed on a control inside the row belongs to that control, not to the row. */
function onControl(event: MouseEvent): boolean {
  const target = event.target as Element
  return target.closest('button, a, input, select, textarea, label, [role="menu"]') !== null
}

/**
 * A table of records with sorting, row selection, a toolbar and a menu per row. Sorting and selection
 * work on their own; pass `sort` or `selected` to hold either yourself. On a narrow screen the table
 * scrolls sideways inside its own box.
 */
export function DataTable<Row>({
  rows,
  rowKey,
  columns,
  caption,
  rowLabel,
  selectable = false,
  selected,
  defaultSelected,
  onSelectedChange,
  sort,
  defaultSort,
  onSortChange,
  search,
  toolbar,
  actions,
  bulkActions,
  rowMenu,
  onRowClick,
  empty = 'Nothing to show yet',
  loading = false,
  footer,
  className,
}: DataTableProps<Row>) {
  const captionId = useId()
  const [ownSort, setOwnSort] = useState<DataTableSort | null>(defaultSort ?? null)
  const [ownSelected, setOwnSelected] = useState<RowKey[]>(defaultSelected ?? [])
  const [query, setQuery] = useState('')

  const activeSort = sort !== undefined ? sort : ownSort
  const selectedKeys = selected ?? ownSelected
  const chosen = new Set(selectedKeys)

  const needle = search ? query.trim().toLowerCase() : ''
  const found = search && needle ? rows.filter((row) => search.text(row).toLowerCase().includes(needle)) : rows
  const sortBy = activeSort ? columns.find((column) => column.key === activeSort.key)?.sortValue : undefined
  const visible = activeSort && sortBy ? sortRows(found, sortBy, activeSort.direction) : found

  // Picked rows stay picked while a search hides them, so bulk actions still reach them.
  const selectedRows = rows.filter((row) => chosen.has(rowKey(row)))
  const visibleKeys = visible.map(rowKey)
  const allChosen = visibleKeys.length > 0 && visibleKeys.every((key) => chosen.has(key))
  const someChosen = visibleKeys.some((key) => chosen.has(key))

  const columnCount = columns.length + (selectable ? 1 : 0) + (rowMenu ? 1 : 0)
  const showBulk = selectable && bulkActions !== undefined && selectedRows.length > 0
  const showBar = showBulk || search !== undefined || toolbar != null || actions != null

  function changeSelected(next: RowKey[]) {
    if (selected === undefined) setOwnSelected(next)
    onSelectedChange?.(next)
  }

  function toggleRow(key: RowKey) {
    changeSelected(chosen.has(key) ? selectedKeys.filter((k) => k !== key) : [...selectedKeys, key])
  }

  function toggleAll() {
    const shown = new Set(visibleKeys)
    const others = selectedKeys.filter((key) => !shown.has(key))
    changeSelected(allChosen ? others : [...others, ...visibleKeys])
  }

  function changeSort(key: string) {
    const next = nextSort(activeSort, key)
    if (sort === undefined) setOwnSort(next)
    onSortChange?.(next)
  }

  function cellProps(column: DataTableColumn<Row>) {
    return { className: column.align === 'end' ? 'k-table-end' : undefined }
  }

  return (
    <div className={cn('k-card', 'k-datatable', className)}>
      {showBar && (
        <div className="k-table-bar">
          {showBulk ? (
            <>
              <span className="k-table-count" role="status">
                {selectedRows.length} selected
              </span>
              {bulkActions(selectedRows)}
              <span className="k-gap" />
              <Button variant="secondary" size="sm" onClick={() => changeSelected([])}>
                Clear
              </Button>
            </>
          ) : (
            <>
              {search && (
                <SearchInput
                  className="k-table-search"
                  label={search.placeholder ?? 'Search'}
                  placeholder={search.placeholder ?? 'Search'}
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              )}
              {toolbar}
              {actions != null && (
                <>
                  <span className="k-gap" />
                  {actions}
                </>
              )}
            </>
          )}
        </div>
      )}

      {/* The scrolling box takes focus, so the arrow keys can scroll a table wider than the screen. */}
      <div className="k-table-scroll" role="region" aria-labelledby={captionId} tabIndex={0}>
        <table className="k-table" aria-busy={loading || undefined}>
          <caption id={captionId} className="k-sr">
            {caption}
          </caption>
          <thead>
            <tr>
              {selectable && (
                <th scope="col" className="k-table-narrow">
                  <Checkbox
                    aria-label="Select all"
                    checked={allChosen}
                    disabled={loading || visibleKeys.length === 0}
                    onChange={toggleAll}
                    // The dash that means "some, not all" can only be set on the element itself.
                    ref={(box: HTMLInputElement | null) => {
                      if (box) box.indeterminate = someChosen && !allChosen
                    }}
                  />
                </th>
              )}
              {columns.map((column) => {
                const direction = activeSort?.key === column.key ? activeSort.direction : undefined
                const style: CSSProperties | undefined = column.width != null ? { width: column.width } : undefined
                return (
                  <th
                    key={column.key}
                    scope="col"
                    {...cellProps(column)}
                    // A column's width is its own, so it is set here.
                    style={style}
                    aria-sort={column.sortValue ? (direction ? sortLabel[direction] : 'none') : undefined}
                  >
                    {column.sortValue ? (
                      <button type="button" className="k-sort" onClick={() => changeSort(column.key)}>
                        {column.header}
                        <span aria-hidden="true">{direction ? sortArrow[direction] : ''}</span>
                      </button>
                    ) : (
                      column.header
                    )}
                  </th>
                )
              })}
              {rowMenu && (
                <th scope="col" className="k-table-narrow">
                  <span className="k-sr">Actions</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              skeletonRows.map((r) => (
                <tr key={r}>
                  {selectable && (
                    <td>
                      <Skeleton width={16} height={16} />
                    </td>
                  )}
                  {columns.map((column, c) => (
                    <td key={column.key} {...cellProps(column)}>
                      {r === 0 && c === 0 && <span className="k-sr">Loading</span>}
                      <Skeleton width={skeletonWidths[(r + c) % skeletonWidths.length]} />
                    </td>
                  ))}
                  {rowMenu && <td />}
                </tr>
              ))
            ) : visible.length === 0 ? (
              <tr className="k-table-empty">
                <td colSpan={columnCount}>{needle ? `No results for “${query.trim()}”` : empty}</td>
              </tr>
            ) : (
              visible.map((row, index) => {
                const key = rowKey(row)
                const isChosen = chosen.has(key)
                const name = rowLabel ? rowLabel(row) : `row ${index + 1}`
                return (
                  <tr
                    key={key}
                    className={cn(isChosen && 'k-sel', onRowClick && 'k-table-row--click') || undefined}
                    tabIndex={onRowClick ? 0 : undefined}
                    onClick={
                      onRowClick &&
                      ((event) => {
                        if (!onControl(event)) onRowClick(row)
                      })
                    }
                    onKeyDown={
                      onRowClick &&
                      ((event) => {
                        // Only when the row itself has focus: Enter on a button inside it is that button's.
                        if (event.key === 'Enter' && event.target === event.currentTarget) onRowClick(row)
                      })
                    }
                  >
                    {selectable && (
                      <td>
                        <Checkbox
                          aria-label={`Select ${name}`}
                          checked={isChosen}
                          onChange={() => toggleRow(key)}
                        />
                      </td>
                    )}
                    {columns.map((column) => {
                      const content = column.cell
                        ? column.cell(row)
                        : String((row as Record<string, unknown>)[column.key] ?? '')
                      return column.rowHeader ? (
                        <th key={column.key} scope="row" {...cellProps(column)}>
                          {content}
                        </th>
                      ) : (
                        <td key={column.key} {...cellProps(column)}>
                          {content}
                        </td>
                      )
                    })}
                    {rowMenu && (
                      // Clicks in the menu, wherever it is drawn, never count as a click on the row.
                      <td onClick={(event) => event.stopPropagation()}>
                        <DropdownMenu
                          align="end"
                          items={rowMenu(row)}
                          trigger={
                            <Button
                              variant="ghost"
                              size="sm"
                              icon="more"
                              iconOnly
                              aria-label={`More for ${name}`}
                              className="k-table-more"
                            />
                          }
                        />
                      </td>
                    )}
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>

      {footer != null && <div className="k-table-foot">{footer}</div>}
    </div>
  )
}
