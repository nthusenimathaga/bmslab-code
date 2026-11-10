import { useState, type KeyboardEvent } from 'react'
import { cn } from '../foundations/cn'
import { barPercent } from './chartScale'

export type BarChartDatum = {
  /** The bar's full name, read out and shown beside its value: "Oct". */
  label: string
  /** For money, whole cents. */
  value: number
  /** A shorter name to write under the bar when space is tight: "O". */
  shortLabel?: string
}

export type BarChartProps = {
  /** Heads the chart and names it for screen readers: "Revenue". */
  title: string
  data: BarChartDatum[]
  /** How a value is written. For money pass `formatRand`. */
  formatValue?: (value: number) => string
  /** The value a full-height bar stands for. Defaults to the largest value in the data. */
  max?: number
  /** The index of the picked bar, whose value shows in the heading. Pass it to hold the pick yourself. */
  selected?: number
  /** Defaults to the last bar: the latest period. */
  defaultSelected?: number
  onSelectedChange?: (index: number) => void
  className?: string
}

/**
 * A card with one series of bars. Every bar is a button named with its label and value, so the
 * figures are there for screen readers and the keyboard too: the arrow keys move along the bars
 * and Enter picks one.
 */
export function BarChart({
  title,
  data,
  formatValue = String,
  max,
  selected,
  defaultSelected,
  onSelectedChange,
  className,
}: BarChartProps) {
  const [ownSelected, setOwnSelected] = useState(defaultSelected ?? data.length - 1)
  const index = selected ?? ownSelected
  const picked = data[index]
  const top = max ?? Math.max(0, ...data.map((d) => d.value))
  // One bar is in the tab order; the arrow keys reach the rest.
  const tabStop = picked ? index : 0

  function pick(next: number) {
    if (selected === undefined) setOwnSelected(next)
    onSelectedChange?.(next)
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, at: number) {
    const last = data.length - 1
    const moves: Record<string, number> = {
      ArrowLeft: Math.max(0, at - 1),
      ArrowRight: Math.min(last, at + 1),
      Home: 0,
      End: last,
    }
    const to = moves[event.key]
    if (to === undefined) return
    event.preventDefault()
    const bars = event.currentTarget.parentElement?.children
    ;(bars?.[to] as HTMLElement | undefined)?.focus()
  }

  return (
    <figure className={cn('k-card', 'k-chart', className)}>
      <figcaption className="k-chart-head">
        <span className="k-chart-title">{title}</span>
        {picked && (
          <span className="k-chart-tip">
            {picked.label} · {formatValue(picked.value)}
          </span>
        )}
      </figcaption>
      <div className="k-bars" role="group" aria-label={title}>
        {data.map((datum, i) => (
          <button
            key={`${i}-${datum.label}`}
            type="button"
            className="k-bar"
            // Each bar's height comes from its value, so it is set here.
            style={{ height: `${barPercent(datum.value, top)}%` }}
            aria-label={`${datum.label} ${formatValue(datum.value)}`}
            aria-pressed={i === index}
            tabIndex={i === tabStop ? 0 : -1}
            onClick={() => pick(i)}
            onKeyDown={(event) => onKeyDown(event, i)}
          />
        ))}
      </div>
      <div className="k-bar-labels" aria-hidden="true">
        {data.map((datum, i) => (
          <span key={`${i}-${datum.label}`}>{datum.shortLabel ?? datum.label}</span>
        ))}
      </div>
    </figure>
  )
}
