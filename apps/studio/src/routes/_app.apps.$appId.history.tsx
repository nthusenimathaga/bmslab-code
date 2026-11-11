import type { VersionSummary, WorkspaceView } from '@bms/shared/workspace'
import { Link, createFileRoute, useRouter } from '@tanstack/react-router'
import { useRef, useState } from 'react'
import { Icon } from '../components/Icon'
import { Problem } from '../components/Problem'
import { AppName } from '../features/workspace/components/AppName'
import { PreviewPane } from '../features/workspace/components/PreviewPane'
import { VersionBar } from '../features/workspace/components/VersionBar'
import { VersionList } from '../features/workspace/components/VersionList'
import { usePreview } from '../features/workspace/usePreview'
import { api } from '../lib/api'
import { useAction } from '../lib/hooks'

export const Route = createFileRoute('/_app/apps/$appId/history')({
  loader: async ({ params }) => {
    const [ws, versions] = await Promise.all([
      api<WorkspaceView>(`/apps/${params.appId}/workspace`),
      api<VersionSummary[]>(`/apps/${params.appId}/versions`),
    ])
    return { ws, versions }
  },
  component: History,
})

function History() {
  const router = useRouter()
  const { appId } = Route.useParams()
  const { ws, versions } = Route.useLoaderData()
  const current = versions.find((v) => v.current)
  // The version being looked at and where it is running. The current one is already up as the
  // Test version; an older one is started as a temporary copy when the owner picks it.
  const [picked, setPicked] = useState(current?.n ?? null)
  const [url, setUrl] = useState(current ? ws.previewUrl : null)
  const wanted = useRef(picked)
  const action = useAction()
  const preview = usePreview(url, picked, undefined, ws.previewPass)

  const look = async (version: VersionSummary) => {
    wanted.current = version.n
    setPicked(version.n)
    action.setError(null)
    if (version.current) return setUrl(ws.previewUrl)
    setUrl(null)
    await action.run(async () => {
      const copy = await api<{ url: string }>(`/apps/${appId}/versions/${version.n}/view`, { method: 'POST' })
      // The owner may have clicked on to another version while this one was starting.
      if (wanted.current === version.n) setUrl(copy.url)
    })
  }

  // Roll back: Live returns to the version it ran before, in one step.
  const rollBack = async () => {
    const ok = await action.run(() => api(`/apps/${appId}/rollback`, { method: 'POST' }))
    if (ok) await router.navigate({ to: '/apps/$appId/release', params: { appId } })
  }

  const restore = async (n: number) => {
    const ok = await action.run(() => api(`/apps/${appId}/versions/${n}/restore`, { method: 'POST' }))
    if (ok) await router.navigate({ to: '/apps/$appId', params: { appId } })
  }

  return (
    <div className="wk">
      <header className="wk-top">
        <div className="l">
          <AppName app={ws.app} />
        </div>
        <div className="r">
          <VersionBar picked={picked} path={url && preview.path} onLatest={current && (() => look(current))} />
          <Link className="b b-sm" to="/apps/$appId" params={{ appId }}>
            <Icon name="close" size={15} />
            Close history
          </Link>
        </div>
      </header>

      <div className="wk-body">
        <section className="wk-chat" aria-label="Version history">
          <div className="vers-head">
            <h2 className="h2">Version history</h2>
            <span className="sub">
              {versions.length} {versions.length === 1 ? 'version' : 'versions'}
            </span>
          </div>
          {ws.live.version !== null && (
            <div className="vers-live" data-testid="live-version">
              <span>
                Live is on <b>version {ws.live.version}</b>
                {ws.live.previous !== null && <small className="sub"> · rolling back changes what customers see, at once</small>}
              </span>
              {ws.live.previous !== null && ws.app.canEdit && (
                <button className="b" disabled={action.busy} onClick={rollBack}>
                  Roll back to version {ws.live.previous}
                </button>
              )}
            </div>
          )}
          <VersionList versions={versions} picked={picked} canEdit={ws.app.canEdit} busy={action.busy} onLook={look} onRestore={restore} />
          <Problem>{action.error}</Problem>
          <p className="sub vers-note">Restoring makes a new version from the old one. Nothing is lost.</p>
        </section>

        <PreviewPane
          preview={preview}
          empty={
            picked === null
              ? 'Your app will appear here once the first step is built.'
              : action.error
                ? `Version ${picked} could not be shown.`
                : `Starting version ${picked}…`
          }
        />
      </div>
    </div>
  )
}
