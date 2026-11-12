import { Link } from '@tanstack/react-router'
import type { Me } from '../lib/api'
import { credits } from '../lib/format'
import { AccountMenu } from './AccountMenu'
import { WorkspaceName } from './WorkspaceName'

type Page = 'apps' | 'billing' | 'team' | 'help' | 'account' | 'settings'
type TopBarProps = { me: Me; current: Page }

const pages = [
  { id: 'apps', to: '/', label: 'Apps' },
  { id: 'billing', to: '/billing', label: 'Billing' },
  { id: 'team', to: '/team', label: 'Team' },
  { id: 'help', to: '/help', label: 'Help' },
] as const

/** The bar across the top of Apps, Billing, Team, Help, Account and Settings. */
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
          <Link to="/admin" className="nl">
            Admin
          </Link>
        )}
      </nav>
      {me.credits !== null && (
        <Link className="credits" data-testid="credits" to="/billing" style={{ textDecoration: 'none' }}>
          {credits(me.credits)} credits
        </Link>
      )}
      <AccountMenu me={me} current={current === 'account' || current === 'settings'} />
    </header>
  )
}
