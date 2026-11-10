import { ideas } from '@bms/shared/brief'
import { Link, createFileRoute } from '@tanstack/react-router'
import { api, type AppSummary } from '../lib/api'
import { Icon, TopBar, ago, stageLabel } from '../lib/ui'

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
        <main className="empty">
          <div>
            <div className="tiles" aria-hidden="true">
              <span />
              <span>
                <Icon name="plus" size={20} />
              </span>
              <span />
            </div>
            <h1>No apps yet</h1>
            <p className="mut" style={{ marginTop: 8, lineHeight: 1.6 }}>
              Describe what your business needs.
              <br />
              We’ll plan it with you before anything is built.
            </p>
            {canBuild && (
              <>
                <div className="row wrap" style={{ marginTop: 24, justifyContent: 'center' }}>
                  <Link className="b bp" to="/new">
                    <Icon name="plus" size={15} stroke={2} />
                    New app
                  </Link>
                </div>
                <p className="small" style={{ margin: '40px 0 10px', color: 'var(--subtle)' }}>
                  Popular with businesses like yours
                </p>
                <div className="chips">
                  {ideas.map((idea) => (
                    <Link key={idea} className="chip-lg" to="/new" search={{ idea }}>
                      {idea}
                    </Link>
                  ))}
                </div>
              </>
            )}
          </div>
        </main>
      </div>
    )
  }

  return (
    <div className="page">
      <TopBar me={me} current="apps" />
      <main className="main w-1040">
        <div className="row between">
          <h1>Apps</h1>
          {canBuild && (
            <Link className="b bp" to="/new">
              <Icon name="plus" size={15} stroke={2} />
              New app
            </Link>
          )}
        </div>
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
                to={a.stage === 'brief' ? '/apps/$appId/brief' : '/apps/$appId/plan'}
                params={{ appId: a.id }}
              >
                <span className="name">
                  <span className="letter">{a.name.charAt(0).toUpperCase()}</span>
                  <span style={{ minWidth: 0 }}>
                    <b>{a.name}</b>
                    <small>Not published</small>
                  </span>
                </span>
                <span className="status">
                  <span className={`dot${a.stage === 'approved' ? ' navy' : ''}`} />
                  {stageLabel[a.stage]}
                </span>
                <span className="when">{ago(a.updatedAt)}</span>
                <span style={{ color: 'var(--faint)', display: 'flex' }}>
                  <Icon name="chevronRight" />
                </span>
              </Link>
            ))}
          </div>
        </div>
      </main>
    </div>
  )
}
