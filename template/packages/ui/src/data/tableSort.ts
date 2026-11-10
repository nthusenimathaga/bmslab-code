export type SortDirection = 'asc' | 'desc'

/** Which column a table is sorted by, and which way. */
export type DataTableSort = { key: string; direction: SortDirection }

/** Numbers compare as numbers. Text compares the way people read it: "Item 2" before "Item 10", case ignored. */
export function compareValues(a: string | number, b: string | number): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b
  return String(a).localeCompare(String(b), 'en-ZA', { numeric: true, sensitivity: 'base' })
}

/** A sorted copy of the rows. Rows with equal values keep the order they came in. */
export function sortRows<Row>(
  rows: readonly Row[],
  value: (row: Row) => string | number,
  direction: SortDirection,
): Row[] {
  const sign = direction === 'asc' ? 1 : -1
  return rows
    .map((row, index) => ({ row, index, value: value(row) }))
    .sort((a, b) => sign * compareValues(a.value, b.value) || a.index - b.index)
    .map((entry) => entry.row)
}

/**
 * The sort after a click on a column header. A new column starts with the largest or latest first,
 * as on the board; a second click on the same column turns it round.
 */
export function nextSort(current: DataTableSort | null | undefined, key: string): DataTableSort {
  if (current?.key !== key) return { key, direction: 'desc' }
  return { key, direction: current.direction === 'desc' ? 'asc' : 'desc' }
}
