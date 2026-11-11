import { Link } from '@tanstack/react-router'
import type { Me } from '../lib/api'
import { credits, initials } from '../lib/format'
import { WorkspaceName } from './WorkspaceName'

type Page = 'apps' | 'billing' | 'team' | 'help' | 'account'
type TopBarProps = { me: Me; current: Page }

const pages = [
  { id: 'apps', to: '/', label: 'Apps' },
  { id: 'billing', to: '/billing', label: 'Billing' },
  { id: 'team', to: '/team', label: 'Team' },
  { id: 'help', to: '/help', label: 'Help' },
] as const

/** The bar across the top of Apps, Billing, Team, Help and Account. */
export function TopBar({ me, current }: TopBarProps) {
  return (
    <header className="top">
      <Link to="/" aria-label="BMS Lab">
        <img className="logo" src="/logo.png" alt="BMS Lab" />
      </Link>
      <span className="bar" aria-hidden="true" />
      <WorkspaceName me={me} />
      <nav aria-label="Main">
        {pages.map((page) => (
          <Link key={page.id} to={page.to} className={`nl${current === page.id ? ' on' : ''}`} aria-current={current === page.id ? 'page' : undefined}>
            {page.label}
          </Link>
        ))}
        {me.operator && (
          <Link to="/admin/review" className="nl">
            Admin
          </Link>
        )}
      </nav>
      {me.credits !== null && (
        <Link className="credits" data-testid="credits" to="/billing" style={{ textDecoration: 'none' }}>
          {credits(me.credits)} credits
        </Link>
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
