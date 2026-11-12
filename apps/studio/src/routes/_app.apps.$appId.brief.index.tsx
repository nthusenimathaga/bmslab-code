import { briefSections, missing, type Brief, type BriefSection } from '@bms/shared/brief'
import { Link, createFileRoute, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { BackIcon } from '../components/BackIcon'
import { FlowBar } from '../components/FlowBar'
import { Problem } from '../components/Problem'
import { SummarySection } from '../features/brief/components/SummarySection'
import { api, type AppDetail } from '../lib/api'
import { useAction } from '../lib/hooks'

export const Route = createFileRoute('/_app/apps/$appId/brief/')({
  loader: ({ params }) => api<AppDetail>(`/apps/${params.appId}`),
  component: BriefSummary,
})

function BriefSummary() {
  const router = useRouter()
  const { appId } = Route.useParams()
  const app = Route.useLoaderData()
  const { me } = Route.useRouteContext()
  const [brief, setBrief] = useState(app.brief.data)
  const [editing, setEditing] = useState<BriefSection['key'] | null>(null)
  const action = useAction()
  const canEdit = app.canEdit && !app.brief.locked
  const todo = missing(brief)

  const save = async (next: Brief) => {
    const ok = await action.run(async () => {
      const saved = await api<{ data: Brief }>(`/apps/${appId}/brief`, { method: 'PUT', body: { data: next } })
      setBrief(saved.data)
    })
    if (ok) setEditing(null)
  }

  const createPlan = async () => {
    const ok = await action.run(() => api(`/apps/${appId}/plan`, { method: 'POST' }))
    if (ok) await router.navigate({ to: '/apps/$appId/plan', params: { appId } })
  }

  return (
    <div className="page">
      <FlowBar
        deletable={me.role === 'owner' && app.stage !== 'approved' ? { id: app.id, name: app.name } : null}
        title={brief.appName ?? app.name}
        step="brief"
        back={
          <Link to="/" className="back" aria-label="Back to apps">
            <BackIcon />
          </Link>
        }
      />
      <div className="scroll">
        <main className="brief">
          <p className="small" style={{ color: 'var(--subtle)' }}>
            Brief
          </p>
          <h1>{brief.appName ?? app.name}</h1>
          {(brief.summary ?? brief.goal) && <p className="lead">{brief.summary ?? brief.goal}</p>}

          {briefSections(brief).map((section) => (
            <SummarySection
              key={section.key}
              section={section}
              brief={brief}
              canEdit={canEdit}
              editing={editing === section.key}
              busy={action.busy}
              onEdit={() => setEditing(section.key)}
              onSave={save}
              onCancel={() => setEditing(null)}
            />
          ))}

          <div style={{ marginTop: 32, display: 'flex', flexDirection: 'column', gap: 12 }}>
            {canEdit && todo.length > 0 && (
              <p className="note note-ok">Still needed before a plan can be made: {todo.map((item) => item.label).join(', ')}.</p>
            )}
            <Problem>{action.error}</Problem>
          </div>
          <div className="row end" style={{ marginTop: 16 }}>
            {app.brief.locked ? (
              <Link className="b bp" style={{ padding: '0 16px' }} to="/apps/$appId/plan" params={{ appId }}>
                See build steps
              </Link>
            ) : (
              canEdit && (
                <>
                  <Link className="b" to="/apps/$appId/brief/chat" params={{ appId }}>
                    Edit in chat
                  </Link>
                  <button className="b bp" style={{ padding: '0 16px' }} disabled={action.busy || todo.length > 0} onClick={createPlan}>
                    Create plan
                  </button>
                </>
              )
            )}
          </div>
        </main>
      </div>
    </div>
  )
}
