import { Link, createFileRoute, redirect } from '@tanstack/react-router'
import { BackIcon } from '../components/BackIcon'
import { FlowBar } from '../components/FlowBar'
import { GuidedForm } from '../features/brief/components/GuidedForm'
import { useBriefChat } from '../features/brief/useBriefChat'
import { api, type AppDetail } from '../lib/api'

// The same briefing conversation as the chat, shown one question at a time.
export const Route = createFileRoute('/_app/apps/$appId/brief/guided')({
  loader: async ({ params }) => {
    const app = await api<AppDetail>(`/apps/${params.appId}`)
    if (app.brief.locked) throw redirect({ to: '/apps/$appId/plan', params })
    return app
  },
  component: GuidedBrief,
})

function GuidedBrief() {
  const { appId } = Route.useParams()
  const loaded = Route.useLoaderData()
  const { me } = Route.useRouteContext()
  const chat = useBriefChat(appId, loaded.brief, { guided: true })

  return (
    <div className="page">
      <FlowBar
        deletable={me.role === 'owner' && loaded.stage !== 'approved' ? { id: loaded.id, name: loaded.name } : null}
        title={chat.brief.appName ?? 'New app'}
        step="brief"
        back={
          <Link to="/" className="back" aria-label="Back to apps">
            <BackIcon />
          </Link>
        }
      />
      <div className="scroll">
        <main className="wizard">
          <GuidedForm appId={appId} chat={chat} />
        </main>
      </div>
    </div>
  )
}
