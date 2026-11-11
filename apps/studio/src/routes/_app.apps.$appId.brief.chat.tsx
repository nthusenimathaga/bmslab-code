import { Link, createFileRoute, redirect } from '@tanstack/react-router'
import { useEffect, useRef } from 'react'
import { BackIcon } from '../components/BackIcon'
import { FlowBar } from '../components/FlowBar'
import { Problem } from '../components/Problem'
import { BriefComposer } from '../features/brief/components/BriefComposer'
import { BriefSoFar } from '../features/brief/components/BriefSoFar'
import { BriefThread } from '../features/brief/components/BriefThread'
import { useBriefChat } from '../features/brief/useBriefChat'
import { api, type AppDetail } from '../lib/api'

export const Route = createFileRoute('/_app/apps/$appId/brief/chat')({
  loader: async ({ params }) => {
    const app = await api<AppDetail>(`/apps/${params.appId}`)
    if (app.brief.locked) throw redirect({ to: '/apps/$appId/plan', params })
    return app
  },
  component: BriefChat,
})

function BriefChat() {
  const { appId } = Route.useParams()
  const loaded = Route.useLoaderData()
  const chat = useBriefChat(appId, loaded.brief)
  const end = useRef<HTMLDivElement>(null)

  // Keep the newest message in view.
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' })
  }, [chat.messages.length, chat.busy])

  const last = chat.messages.at(-1)

  return (
    <div className="page">
      <FlowBar
        title={chat.brief.appName ?? 'New app'}
        step="brief"
        back={
          <Link to="/" className="back" aria-label="Back to apps">
            <BackIcon />
          </Link>
        }
      />
      <div className="chat">
        <section className="talk" aria-label="Conversation">
          <BriefThread messages={chat.messages} busy={chat.busy} canEdit={loaded.canEdit} onAnswer={chat.send} />
          <Problem>{chat.error}</Problem>

          {loaded.canEdit && (
            <BriefComposer placeholder={last?.options ? 'Or type your own answer…' : 'Type an answer…'} busy={chat.busy} onSend={chat.send} />
          )}
          <div ref={end} />
        </section>

        <BriefSoFar appId={appId} brief={chat.brief} />
      </div>
    </div>
  )
}
