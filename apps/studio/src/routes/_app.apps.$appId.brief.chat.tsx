import { missing } from '@bms/shared/brief'
import { Link, createFileRoute, redirect } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { BackIcon } from '../components/BackIcon'
import { FlowBar } from '../components/FlowBar'
import { Icon } from '../components/Icon'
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
  const { me } = Route.useRouteContext()
  const chat = useBriefChat(appId, loaded.brief)
  const end = useRef<HTMLDivElement>(null)

  // Keep the newest message in view.
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' })
  }, [chat.messages.length, chat.busy])

  const last = chat.messages.at(-1)
  // Once nothing the plan needs is missing, the next step is offered instead of more questions.
  const ready = missing(chat.brief).length === 0 && !chat.busy
  const [adding, setAdding] = useState(false)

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
        <div className="chat">
          <section className="talk" aria-label="Chat">
            <BriefThread messages={chat.messages} busy={chat.busy} canEdit={loaded.canEdit} onAnswer={chat.send} />
            <Problem>{chat.error}</Problem>

            {loaded.canEdit &&
              (ready && !adding ? (
                <div className="ready" data-testid="brief-ready">
                  <div>
                    <b>Summary ready!</b>
                    <span className="sub">Next, choose how your app looks.</span>
                  </div>
                  <div className="row wrap">
                    <button className="b bq" onClick={() => setAdding(true)}>
                      Add details
                    </button>
                    <Link className="b" to="/apps/$appId/brief" params={{ appId }}>
                      Review
                    </Link>
                    <Link className="b bp" to="/apps/$appId/design" params={{ appId }}>
                      Next: Design
                      <Icon name="chevronRight" size={15} stroke={2} />
                    </Link>
                  </div>
                </div>
              ) : (
                <BriefComposer placeholder={last?.options ? 'Or type your own answer…' : 'Type an answer…'} busy={chat.busy} onSend={chat.send} />
              ))}
            <div ref={end} />
          </section>

          <BriefSoFar appId={appId} brief={chat.brief} />
        </div>
      </div>
    </div>
  )
}
