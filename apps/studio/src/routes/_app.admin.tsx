import type { AdminAccess, AdminCounts } from '@bms/shared/admin'
import { Link, Outlet, createFileRoute, redirect, useRouter } from '@tanstack/react-router'
import { api } from '../lib/api'

/**
 * The admin console: how the BMS Lab team runs the platform. It opens only for someone on the
 * team whose browser has given a code from their authenticator app.
 */
export const Route = createFileRoute('/_app/admin')({
  beforeLoad: async ({ context }) => {
    if (!context.me.operator) throw redirect({ to: '/' })
    const access = await api<AdminAccess>('/admin/access')
    if (access.state !== 'ok') throw redirect({ to: '/admin/access' })
  },
  loader: () => api<AdminCounts>('/admin/counts'),
  component: Console,
})

const pages = [
  { to: '/admin', label: 'Overview', exact: true },
  { to: '/admin/review', label: 'App Checks', count: 'reviews' },
  { to: '/admin/workspaces', label: 'Workspaces' },
  { to: '/admin/invites', label: 'Invites' },
  { to: '/admin/builds', label: 'Builds' },
  { to: '/admin/help', label: 'Help', count: 'help' },
  { to: '/admin/safety', label: 'Safety Alerts', count: 'flags' },
  { to: '/admin/audit', label: 'Security Log' },
] as const

function Console() {
  const router = useRouter()
  const counts = Route.useLoaderData()
  const leave = async () => {
    await api('/admin/access/leave', { method: 'POST' })
    await router.navigate({ to: '/' })
  }
  return (
    <div className="adm">
      <nav aria-label="Admin">
        <div className="brand">
          <b>BMS Lab</b>Admin
        </div>
        <div>
          {pages.map((page) => (
            <Link key={page.to} to={page.to} activeOptions={{ exact: 'exact' in page }} activeProps={{ 'aria-current': 'page' }}>
              {page.label}
              <small>{('count' in page && counts[page.count]) || ''}</small>
            </Link>
          ))}
        </div>
        <div className="foot">
          <Link to="/" style={{ height: 'auto', padding: 0 }}>
            Back to workspace
          </Link>
          <button onClick={leave}>Close console</button>
          <span>{typeof window !== 'undefined' && window.location.hostname.endsWith('.localhost') ? 'Local computer' : 'Live System · South Africa'}</span>
        </div>
      </nav>
      <main>
        <Outlet />
      </main>
    </div>
  )
}
