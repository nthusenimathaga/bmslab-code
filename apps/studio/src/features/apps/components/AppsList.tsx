import { appStatusLabel } from '@bms/shared/workspace'
import { Link } from '@tanstack/react-router'
import { Icon } from '../../../components/Icon'
import type { AppSummary } from '../../../lib/api'
import { ago, statusDot } from '../../../lib/format'

/** The workspace's apps, each leading to where it stands: its brief, its plan or the builder. */
export function AppsList({ apps }: { apps: AppSummary[] }) {
  return (
    <div className="apps">
      <div>
        <div className="cols head">
          <span>Name</span>
          <span>Status</span>
          <span>Updated</span>
          <span />
        </div>
        {apps.map((a) => (
          <Link
            key={a.id}
            className="cols"
            to={a.stage === 'brief' ? '/apps/$appId/brief' : a.stage === 'plan' ? '/apps/$appId/plan' : '/apps/$appId'}
            params={{ appId: a.id }}
          >
            <span className="name">
              <span className="letter">{a.name.charAt(0).toUpperCase()}</span>
              <span style={{ minWidth: 0 }}>
                <b>{a.name}</b>
                <small>{a.status === 'live' ? 'Published' : a.status === 'review' ? 'Waiting for review' : 'Not published'}</small>
              </span>
            </span>
            <span className="status">
              <span className={statusDot[a.status]} />
              {appStatusLabel[a.status]}
            </span>
            <span className="when">{ago(a.updatedAt)}</span>
            <span style={{ color: 'var(--faint)', display: 'flex' }}>
              <Icon name="chevronRight" />
            </span>
          </Link>
        ))}
      </div>
    </div>
  )
}
