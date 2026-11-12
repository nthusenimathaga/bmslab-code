import { Link, createFileRoute } from '@tanstack/react-router'
import { Icon } from '../components/Icon'
import { TopBar } from '../components/TopBar'
import { AppsList } from '../features/apps/components/AppsList'
import { EmptyApps } from '../features/apps/components/EmptyApps'
import { api, type AppSummary } from '../lib/api'

export const Route = createFileRoute('/_app/')({
  loader: () => api<AppSummary[]>('/apps'),
  component: Apps,
})

function Apps() {
  const { me } = Route.useRouteContext()
  const apps = Route.useLoaderData()
  const canBuild = me.role !== 'viewer'

  if (!apps.length) {
    return (
      <div className="page">
        <TopBar me={me} current="apps" />
        <div className="scroll">
          <EmptyApps canBuild={canBuild} />
        </div>
      </div>
    )
  }

  return (
    <div className="page">
      <TopBar me={me} current="apps" />
      <div className="scroll">
        <main className="main w-1040">
          {me.suspended && (
            <p className="hold" role="alert">
              Building and publishing are on hold for this workspace until our team has looked. {me.suspended} <Link to="/help">Write to us from the Help page.</Link>
            </p>
          )}
          <div className="row between">
            <h1>Apps</h1>
            {canBuild && (
              <Link className="b bp" to="/new">
                <Icon name="plus" size={15} stroke={2} />
                New app
              </Link>
            )}
          </div>
          <AppsList apps={apps} />
        </main>
      </div>
    </div>
  )
}
