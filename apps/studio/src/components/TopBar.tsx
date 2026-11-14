import { Link } from '@tanstack/react-router'
import type { Me } from '../lib/api'
import { AccountMenu } from './AccountMenu'
import { UsageRing } from './UsageRing'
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
    <>
      <header className="top">
        <Link to="/" aria-label="BMS">
          <img className="logo" src="/logo.png" alt="BMS" />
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
        <span className="push" />
        {me.usage && <UsageRing usage={me.usage} />}
        <AccountMenu me={me} current={current === 'account' || current === 'settings'} />
      </header>
      {current !== 'billing' && <TrialBanner me={me} />}
    </>
  )
}

/** While on the free trial, and once it is over: how long is left, and the way to pay. */
function TrialBanner({ me }: { me: Me }) {
  if (me.plan?.state === 'ended') {
    return (
      <p className="trial-banner over" role="alert">
        Your free trial has ended. Building is paused and your published apps are taking a break.
        <Link to="/billing">Choose a plan</Link>
      </p>
    )
  }
  if (me.plan?.state !== 'trial' || !me.plan.trialEndsAt) return null
  const days = Math.max(1, Math.ceil((new Date(me.plan.trialEndsAt).getTime() - Date.now()) / 86_400_000))
  return (
    <p className="trial-banner">
      Free trial · {days} {days === 1 ? 'day' : 'days'} left.
      <Link to="/billing">Choose a plan</Link>
    </p>
  )
}
