/** One slot in the row of page buttons: a page number, or a gap where pages are left out. */
export type PageItem = number | 'gap'

/**
 * Which page buttons to show. Up to seven pages are all shown. Beyond that the first page, the last page
 * and the pages around the current one stay, always in seven slots so the buttons do not shift about.
 */
export function pageItems(page: number, pageCount: number): PageItem[] {
  const span = (from: number, to: number) => Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i)

  if (pageCount <= 7) return span(1, pageCount)
  if (page <= 4) return [...span(1, 5), 'gap', pageCount]
  if (page >= pageCount - 3) return [1, 'gap', ...span(pageCount - 4, pageCount)]
  return [1, 'gap', page - 1, page, page + 1, 'gap', pageCount]
}

/** The items on a page, written as on the board: "21–40 of 92". */
export function pageSummary(page: number, pageSize: number, total: number): string {
  if (total <= 0) return '0 of 0'
  const from = Math.min((page - 1) * pageSize + 1, total)
  const to = Math.min(page * pageSize, total)
  return `${from}–${to} of ${total}`
}
