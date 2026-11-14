import { fullest, WARN_PERCENT, type Bar, type BuildUsage } from '@bms/shared/usage'
import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { resets } from '../lib/format'
import { useDismiss } from '../lib/hooks'

const R = 8
const AROUND = 2 * Math.PI * R

/** Orange from the warning share, red once a limit is used up. */
const tone = (percent: number) => (percent >= 100 ? ' full' : percent >= WARN_PERCENT ? ' warn' : '')

/** The ring in the top bar: how much of the closest limit is used. It opens the three bars. */
export function UsageRing({ usage }: { usage: BuildUsage }) {
  const [open, setOpen] = useState(false)
  const ref = useDismiss(open, () => setOpen(false))
  const percent = fullest(usage)
  return (
    <div className="ring-wrap" ref={ref}>
      <button
        className={`ring${tone(percent)}${open ? ' on' : ''}`}
        data-testid="usage"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Build usage: ${percent}% used`}
        onClick={() => setOpen(!open)}
      >
        <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
          <circle cx="11" cy="11" r={R} className="under" />
          <circle
            cx="11"
            cy="11"
            r={R}
            className="over"
            strokeDasharray={AROUND}
            strokeDashoffset={AROUND * (1 - percent / 100)}
            transform="rotate(-90 11 11)"
          />
        </svg>
      </button>
      {open && (
        <div className="menu usage-menu" role="dialog" aria-label="Usage">
          <p className="title">Usage</p>
          <UsageBars usage={usage} />
          <hr />
          <Link to="/billing" search={{ tab: 'usage' }} onClick={() => setOpen(false)}>
            View all
          </Link>
        </div>
      )}
    </div>
  )
}

/** Today, this week and this month: what is used of each, and when it starts again. */
export function UsageBars({ usage }: { usage: BuildUsage }) {
  const rows: [string, Bar][] = [
    ['Today', usage.day],
    ['This week', usage.week],
    ['This month', usage.month],
  ]
  return (
    <ul className="bars">
      {rows.map(([label, bar]) => (
        <li key={label}>
          <div className="row between">
            <b>{label}</b>
            <span>{bar.percent}%</span>
          </div>
          <span className={`bar-track${tone(bar.percent)}`}>
            <span style={{ width: `${bar.percent}%` }} />
          </span>
          <small>{resets(bar.resetsAt)}</small>
        </li>
      ))}
    </ul>
  )
}
