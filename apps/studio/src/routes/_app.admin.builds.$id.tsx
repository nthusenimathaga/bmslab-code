import type { BuildDetail } from '@bms/shared/admin'
import { Link, createFileRoute, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { Problem } from '../components/Problem'
import { AskText } from '../features/admin/parts'
import { api } from '../lib/api'
import { when } from '../lib/format'
import { useAction } from '../lib/hooks'
import { buildState } from './_app.admin.index'

export const Route = createFileRoute('/_app/admin/builds/$id')({
  loader: ({ params }) => api<BuildDetail>(`/admin/builds/${params.id}`),
  component: Build,
})

const stepDot = { pending: 'dot', building: 'dot navy', done: 'dot green', failed: 'dot red' } as const

/** One build: its steps, its log and the builder's own summary, with cancel and retry. */
function Build() {
  const router = useRouter()
  const build = Route.useLoaderData()
  const action = useAction()
  const [writing, setWriting] = useState(false)

  const act = (work: () => Promise<unknown>) =>
    action.run(async () => {
      await work()
      await router.invalidate()
    })
  const retry = () =>
    action.run(async () => {
      const again = await api<{ id: string }>(`/admin/builds/${build.id}/retry`, { method: 'POST' })
      await router.navigate({ to: '/admin/builds/$id', params: { id: again.id } })
    })
  // The window is opened by the click itself, so the browser lets it through, and pointed at Test once the address is known.
  const openTest = () => {
    const tab = window.open('about:blank', '_blank')
    void action.run(async () => {
      const { url } = await api<{ url: string }>(`/admin/apps/${build.appId}/open-test`, { body: { runId: build.id } }).catch((err: unknown) => {
        tab?.close()
        throw err
      })
      if (tab) tab.location.href = url
    })
  }

  return (
    <>
      <Link to="/admin/builds" className="small" style={{ textDecoration: 'none' }}>
        ← Builds
      </Link>
      <div className="head" style={{ marginTop: 10 }}>
        <div>
          <h1>
            {build.app} · {build.title}
          </h1>
          <p className="mut small" style={{ marginTop: 4 }}>
            {build.workspace} · {build.startedAt ? `started ${when(build.startedAt)}` : 'not started yet'} · {build.used} of {build.budget} credits
            {build.launches > 1 && ` · ${build.launches} sandboxes`}
          </p>
        </div>
        <span className="small mut">
          <span className={buildState[build.status].dot} />
          {buildState[build.status].label}
        </span>
        <div className="row wrap">
          {build.workspaceId && (
            <button className="b" onClick={() => setWriting(true)}>
              Message Owner
            </button>
          )}
          <button className="b" disabled={action.busy || !build.canOpenTest} title={build.canOpenTest ? undefined : 'Only for a build that failed, or while the owner’s permission on a help request lasts'} onClick={openTest}>
            Open Test as admin
          </button>
          <button className="b bd" disabled={action.busy || !build.canCancel} onClick={() => act(() => api(`/admin/builds/${build.id}/cancel`, { method: 'POST' }))}>
            Cancel build
          </button>
          <button className="b bp" disabled={action.busy || !build.canRetry} onClick={retry}>
            Retry build step
          </button>
        </div>
      </div>
      <Problem>{action.error}</Problem>

      <div className="cols">
        <section style={{ flex: '1 1 260px', maxWidth: 340 }}>
          <h2 className="h2">Build steps</h2>
          {build.steps.length ? (
            <ol className="bsteps">
              {build.steps.map((s, i) => (
                <li key={s.title} className={s.status === 'failed' ? 'failed' : undefined}>
                  <span className={stepDot[s.status]} />
                  <span>
                    {i + 1}. {s.title}
                  </span>
                  <span className="sub num">{s.credits ?? '—'}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="mut small" style={{ marginTop: 10 }}>
              This app has no approved plan.
            </p>
          )}
        </section>
        <section style={{ flex: '999 1 440px' }}>
          <h2 className="h2">Log</h2>
          <pre className="buildlog" data-testid="build-log">
            {build.log.length === 0 && 'Nothing has been reported yet.'}
            {build.log.map((line, i) => (
              <span key={i} className={line.tone === 'plain' ? undefined : line.tone}>
                <time>{new Date(line.at).toLocaleTimeString('en-ZA', { hour12: false })}</time>
                {line.text}
                {'\n'}
              </span>
            ))}
          </pre>
          {build.summary && (
            <p className="small" style={{ marginTop: 14, lineHeight: 1.6 }}>
              <b style={{ fontWeight: 500 }}>Summary:</b> <span className="mut">{build.summary}</span>
            </p>
          )}
        </section>
      </div>

      {writing && build.workspaceId && (
        <AskText
          title={`Write to ${build.workspace}`}
          label="Your message"
          note="It is emailed to the workspace’s owners and shows on their Help page, where they can reply."
          button="Send"
          onClose={() => setWriting(false)}
          onSubmit={(text) => api(`/admin/workspaces/${build.workspaceId}/message`, { body: { text } })}
        />
      )}
    </>
  )
}
