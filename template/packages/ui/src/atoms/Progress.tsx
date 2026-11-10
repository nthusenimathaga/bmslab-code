import { useId, type ReactNode } from 'react'

export type ProgressProps = {
  /** How far along, from 0 to `max`. */
  value: number
  max?: number
  /** Written above the bar on the left. Without it, name the bar with `aria-label`. */
  label?: ReactNode
  /** Writes the percentage above the bar on the right. */
  showValue?: boolean
  'aria-label'?: string
  className?: string
}

/** A bar that fills as something completes: a profile, an upload, a stock count. */
export function Progress({ value, max = 100, label, showValue = false, className, ...rest }: ProgressProps) {
  const labelId = useId()
  const percent = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0
  const rounded = Math.round(percent)

  return (
    <div className={className}>
      {(label != null || showValue) && (
        <div className="k-progress-head">
          <span id={labelId}>{label}</span>
          {showValue && <span className="k-help">{rounded}%</span>}
        </div>
      )}
      <div
        {...rest}
        className="k-progress"
        role="progressbar"
        aria-labelledby={label != null ? labelId : undefined}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={rounded}
      >
        {/* The width is the one value that has to be set here: it is the progress itself. */}
        <span style={{ width: `${percent}%` }} />
      </div>
    </div>
  )
}
