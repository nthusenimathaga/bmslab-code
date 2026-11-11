import { Link } from '@tanstack/react-router'
import type { Me } from '../lib/api'
import { credits, initials } from '../lib/format'
import { WorkspaceName } from './WorkspaceName'

type TopBarProps = { me: Me; current: 'apps' | 'team' | 'account' }

/** The bar across the top of Apps, Team and Account. */
export function TopBar({ me, current }: TopBarProps) {
  return (
    <header className="top">
      <Link to="/" aria-label="BMS Lab">
        <img className="logo" src="/logo.png" alt="BMS Lab" />
      </Link>
      <span className="bar" aria-hidden="true" />
      <WorkspaceName me={me} />
      <nav aria-label="Main">
        <Link to="/" className={`nl${current === 'apps' ? ' on' : ''}`} aria-current={current === 'apps' ? 'page' : undefined}>
          Apps
        </Link>
        <Link to="/team" className={`nl${current === 'team' ? ' on' : ''}`} aria-current={current === 'team' ? 'page' : undefined}>
          Team
        </Link>
        {me.operator && (
          <Link to="/admin/review" className="nl">
            Admin
          </Link>
        )}
      </nav>
      {me.credits !== null && (
        <span className="credits" data-testid="credits">
          {credits(me.credits)} credits
        </span>
      )}
      <Link
        to="/account"
        aria-label="Account"
        aria-current={current === 'account' ? 'page' : undefined}
        className={`avatar${current === 'account' ? ' on' : ''}`}
        style={me.credits === null ? { marginLeft: 'auto' } : undefined}
      >
        {initials(me.user)}
      </Link>
    </header>
  )
}
