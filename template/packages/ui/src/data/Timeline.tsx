import type { ReactNode } from 'react'
import { formatDateTime } from '../formats'
import { cn } from '../foundations/cn'

export type TimelineTone = 'neutral' | 'primary' | 'success' | 'warning' | 'danger' | 'info'

export type TimelineItem = {
  /** What happened: "Invoice INV-0048 sent by SMS". */
  title: ReactNode
  /** When it happened. Written as 09/11/2026 09:14 unless `when` says it another way. */
  at?: string | Date
  /** The time in your own words, such as "Today, 09:14". Shown instead of the formatted `at`. */
  when?: ReactNode
  /** The colour of the dot. Neutral grey suits most steps; keep colour for the ones that matter. */
  tone?: TimelineTone
}

export type TimelineProps = {
  /** Newest first, as an activity feed reads. */
  items: TimelineItem[]
  className?: string
}

/** A list of events down a line, each with a dot, what happened and when. */
export function Timeline({ items, className }: TimelineProps) {
  return (
    <ol className={cn('k-timeline', className)}>
      {items.map((item, index) => {
        const tone = item.tone ?? 'neutral'
        const text = item.when ?? (item.at !== undefined ? formatDateTime(item.at) : null)
        return (
          <li key={index}>
            <span className="k-timeline-rail" aria-hidden="true">
              <span className={cn('k-timeline-dot', tone !== 'neutral' && `k-timeline-dot--${tone}`)} />
              <span className="k-timeline-line" />
            </span>
            <span className="k-timeline-body">
              <span className="k-timeline-title">{item.title}</span>
              {text != null &&
                (item.at !== undefined ? (
                  <time className="k-timeline-time" dateTime={new Date(item.at).toISOString()}>
                    {text}
                  </time>
                ) : (
                  <span className="k-timeline-time">{text}</span>
                ))}
            </span>
          </li>
        )
      })}
    </ol>
  )
}
