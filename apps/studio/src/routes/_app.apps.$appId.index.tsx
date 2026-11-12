import { sections, type Section } from '@bms/shared/dashboard'
import type { WorkspaceView } from '@bms/shared/workspace'
import { Link, createFileRoute, useRouter } from '@tanstack/react-router'
import { Icon } from '../components/Icon'
import { Problem } from '../components/Problem'
import { DashboardPanel } from '../features/dashboard/components/DashboardPanel'
import { PublishButton } from '../features/publish/components/PublishButton'
import { Activity } from '../features/workspace/components/Activity'
import { AddressBar } from '../features/workspace/components/AddressBar'
import { AppName } from '../features/workspace/components/AppName'
import { ChatsMenu } from '../features/workspace/components/ChatsMenu'
import { Composer } from '../features/workspace/components/Composer'
import { EnvSwitch, LiveNotice, LiveStrip } from '../features/workspace/components/EnvSwitch'
import { Message } from '../features/workspace/components/Message'
import { PlanCard } from '../features/workspace/components/PlanCard'
import { PreviewPane } from '../features/workspace/components/PreviewPane'
import { useWorkspace } from '../features/workspace/useWorkspace'
import { api } from '../lib/api'

// `view` is spelled out for the preview too, so each of the two links matches only its own address.
type Search = { chat?: string; mode?: 'plan'; view?: 'preview' | 'dashboard'; section?: Section }

export const Route = createFileRoute('/_app/apps/$appId/')({
  validateSearch: (search): Search => ({
    ...(typeof search.chat === 'string' && { chat: search.chat }),
    ...(search.mode === 'plan' && { mode: 'plan' as const }),
    ...((search.view === 'dashboard' || search.view === 'preview') && { view: search.view }),
    ...(sections.includes(search.section as Section) && { section: search.section as Section }),
  }),
  loader: ({ params }) => api<WorkspaceView>(`/apps/${params.appId}/workspace`),
  component: Workspace,
})

function Workspace() {
  const router = useRouter()
  const { appId } = Route.useParams()
  const search = Route.useSearch()
  const { ws, env, setEnv, chat, chatId, openChat, newChat, preview, selecting, selection, select, setSelection, state, question, blocked, doing, end, on, send, action } =
    useWorkspace(appId, Route.useLoaderData(), search)
  const live = env === 'live'
  const dashboard = search.view === 'dashboard'
  const goSection = (section: Section) =>
    router.navigate({ to: '/apps/$appId', params: { appId }, search: (now) => ({ ...now, view: 'dashboard' as const, section }), replace: true })

  return (
    <div className={`wk${live ? ' live' : ''}`}>
      {live && <LiveStrip onTest={() => setEnv('test')} />}
      <header className="wk-top">
        <div className="l">
          <AppName app={ws.app} />
          <ChatsMenu chats={ws.chats} current={chatId} canEdit={ws.app.canEdit} onPick={openChat} onNew={newChat} />
        </div>
        <div className="r">
          <nav className="views" aria-label="View">
            <Link to="/apps/$appId" params={{ appId }} search={(now) => ({ ...now, view: 'preview' as const, section: undefined })} replace aria-current={dashboard ? undefined : 'page'}>
              <Icon name="eye" size={14} />
              Preview
            </Link>
            <Link to="/apps/$appId" params={{ appId }} search={(now) => ({ ...now, view: 'dashboard' as const })} replace aria-current={dashboard ? 'page' : undefined}>
              <Icon name="grid" size={14} />
              Dashboard
            </Link>
          </nav>
          {dashboard ? <span className="gap" /> : <AddressBar preview={preview} />}
          {ws.app.canEdit && !live && (
            <Link to="/apps/$appId/design" params={{ appId }} className="b b-sm" title="Change your app's style, colours and fonts">
              <Icon name="palette" size={14} />
              Design
            </Link>
          )}
          {ws.live.version !== null && <EnvSwitch env={env} onPick={setEnv} />}
          <PublishButton appId={appId} name={ws.app.name} env={env} live={ws.live} canEdit={ws.app.canEdit} />
        </div>
      </header>

      <div className="wk-body">
        <section className="wk-chat" aria-label="Chat">
          {ws.plan && <PlanCard plan={ws.plan} />}
          <div className="msgs">
            <div className="thread" data-testid="chat">
              {chat?.messages.map((m) => (
                <Message key={m.id} m={m} on={on} />
              ))}
            </div>
            {doing && <Activity text={doing} working={state === 'running'} />}
            <div ref={end} />
          </div>
          <Problem>{action.error}</Problem>
          {live ? (
            <LiveNotice onTest={() => setEnv('test')} />
          ) : (
            ws.app.canEdit && (
              <Composer
                appId={appId}
                startIn={search.mode ?? 'build'}
                blocked={blocked || action.busy}
                answering={question !== null}
                canSelect={ws.version !== null && !dashboard}
                selecting={selecting}
                selection={selection}
                onSelecting={select}
                onDropSelection={() => setSelection(null)}
                onSend={send}
              />
            )
          )}
        </section>

        {dashboard ? (
          <DashboardPanel appId={appId} env={env} section={search.section ?? 'overview'} canEdit={ws.app.canEdit} go={goSection} />
        ) : (
          <PreviewPane
            preview={preview}
            empty={live ? 'Not online yet. Publish your app to see it here.' : 'App not ready yet.'}
            // A page that has just loaded has not heard that the owner is picking something.
            onLoad={() => selecting && preview.post({ bms: 'select', on: true })}
          />
        )}
      </div>
    </div>
  )
}
