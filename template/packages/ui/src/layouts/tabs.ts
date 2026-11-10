/** How many tabs fit along the bottom of a phone. */
export const maxTabs = 4

/**
 * Which navigation items become bottom tabs on a phone. Up to four all fit. With more,
 * the first three stay as tabs and the rest go under More.
 */
export function splitTabs<T>(items: readonly T[]): { tabs: T[]; more: T[] } {
  if (items.length <= maxTabs) return { tabs: [...items], more: [] }
  return { tabs: items.slice(0, maxTabs - 1), more: items.slice(maxTabs - 1) }
}
