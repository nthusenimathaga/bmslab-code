import type { ReactNode } from 'react'
import { cn } from '../foundations/cn'
import { sparklinePoints } from './chartScale'
import { TitleLink } from './TitleLink'

export type StatChangeTone = 'success' | 'danger' | 'neutral'

export type StatCardProps = {
  /** What is being counted: "Revenue". */
  label: string
  /** The figure, already written out. For money pass `formatRand(cents, { showCents: false })`. */
  value: ReactNode
  /** The change since the last period, written with its sign: "+12%" or "-1.1 pts". */
  change?: string
  /**
   * The colour of the change. Left out, a plus is green and a minus is red; set it when a fall is
   * good news, such as a lower no-show rate.
   */
  changeTone?: StatChangeTone
  /** What the change is measured against. */
  changeLabel?: ReactNode
  /** Recent values, oldest first, drawn as a small line beside the figure. Needs at least two. */
  sparkline?: number[]
  /** Makes the whole card a link, such as to the list behind the number. */
  href?: string
  className?: string
}

function toneOf(change: string): StatChangeTone {
  const sign = change.trim()[0]
  if (sign === '+') return 'success'
  // Both the keyboard hyphen and the true minus sign count as a fall.
  return sign === '-' || sign === '−' ? 'danger' : 'neutral'
}

/** One headline number with its change since the last period and, optionally, a sparkline. */
export function StatCard({
  label,
  value,
  change,
  changeTone,
  changeLabel = 'vs last month',
  sparkline,
  href,
  className,
}: StatCardProps) {
  const points = sparkline ? sparklinePoints(sparkline) : ''
  const tone = change === undefined ? 'neutral' : (changeTone ?? toneOf(change))

  return (
    <div className={cn('k-card', 'k-stat', href !== undefined && 'k-linked', className)}>
      <p className="k-stat-label">
        <TitleLink href={href}>{label}</TitleLink>
      </p>
      <div className="k-stat-row">
        <span className="k-stat-value">{value}</span>
        {/* The line only repeats what the change says, so screen readers skip it. */}
        {points && (
          <svg className="k-spark" width="72" height="26" viewBox="0 0 72 26" aria-hidden="true">
            <polyline points={points} />
          </svg>
        )}
      </div>
      {change !== undefined && (
        <p className="k-stat-change">
          <span className={tone === 'neutral' ? undefined : `k-stat-delta--${tone}`}>{change}</span> {changeLabel}
        </p>
      )}
    </div>
  )
}
