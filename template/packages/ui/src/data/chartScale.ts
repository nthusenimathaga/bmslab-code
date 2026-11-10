/**
 * The points of a sparkline, for an SVG polyline. The lowest value sits 2 pixels above the bottom and
 * the highest 2 pixels below the top, so the stroke is never cut off. Fewer than two values draw nothing.
 */
export function sparklinePoints(values: readonly number[], width = 72, height = 26): string {
  if (values.length < 2) return ''
  const low = Math.min(...values)
  const span = Math.max(...values) - low
  const bottom = height - 2
  return values
    .map((value, index) => {
      // A flat series runs along the middle.
      const share = span === 0 ? 0.5 : (value - low) / span
      const x = (index * width) / (values.length - 1)
      const y = bottom - share * (bottom - 2)
      return `${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')
}

/** A bar's height as a whole percentage of the chart's top value, kept between 0 and 100. */
export function barPercent(value: number, max: number): number {
  if (max <= 0) return 0
  return Math.min(100, Math.max(0, Math.round((value / max) * 100)))
}
