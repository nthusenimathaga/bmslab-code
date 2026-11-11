import { appStatusLabel, type AppStatus } from '@bms/shared/workspace'
import { Link } from '@tanstack/react-router'
import { statusDot } from '../../../lib/format'

/** The app's name, which leads back to the apps list, and what the builder is doing when it is not idle. */
export function AppName({ app }: { app: { name: string; status: AppStatus } }) {
  const idle = app.status === 'draft' || app.status === 'ready'
  return (
    <>
      <Link to="/" className="wk-name" title="All apps">
        <img src="/icon.png" alt="" />
        <span>{app.name}</span>
      </Link>
      {!idle && (
        <span className="wk-state">
          <span className={`${statusDot[app.status]}${app.status === 'building' ? ' pulse' : ''}`} />
          {appStatusLabel[app.status]}
        </span>
      )}
    </>
  )
}
