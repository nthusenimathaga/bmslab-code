import { checklist, type Brief } from '@bms/shared/brief'
import { Link } from '@tanstack/react-router'

/** The brief as it stands, beside the chat: what has been answered and what is not set yet. */
export function BriefSoFar({ appId, brief }: { appId: string; brief: Brief }) {
  const items = checklist(brief)
  const answered = items.filter((entry) => entry.value !== null).length
  return (
    <aside className="side" aria-label="Summary so far">
      <div className="row between" style={{ alignItems: 'baseline' }}>
        <h2>App Summary</h2>
        <span className="sub" data-testid="brief-progress">
          {answered} of {items.length}
        </span>
      </div>
      <dl>
        {items.map((entry) => (
          <div key={entry.key}>
            <dt>{entry.label}</dt>
            <dd className={entry.value === null ? 'unset' : undefined}>{entry.value ?? 'Not set'}</dd>
          </div>
        ))}
      </dl>
      <Link className="b" style={{ marginTop: 12, width: '100%' }} to="/apps/$appId/brief" params={{ appId }}>
        Check summary
      </Link>
    </aside>
  )
}
