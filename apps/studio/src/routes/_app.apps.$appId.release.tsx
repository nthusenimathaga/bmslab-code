import type { Release, ReleaseState } from '@bms/shared/publish'
import type { WorkspaceView } from '@bms/shared/workspace'
import { Link, createFileRoute, useRouter } from '@tanstack/react-router'
import { useEffect } from 'react'
import { InReview, Outcome, Published, ReviewerSaid } from '../features/publish/components/ReleaseViews'
import { api } from '../lib/api'

export const Route = createFileRoute('/_app/apps/$appId/release')({
  loader: async ({ params }) => {
    const [ws, { release }] = await Promise.all([api<WorkspaceView>(`/apps/${params.appId}/workspace`), api<{ release: Release | null }>(`/apps/${params.appId}/release`)])
    return { ws, release }
  },
  component: ReleasePage,
})

const label: Record<ReleaseState, { text: string; dot: string }> = {
  review: { text: 'In review', dot: 'orange' },
  changes: { text: 'Changes requested', dot: 'orange' },
  rejected: { text: 'Not approved', dot: 'red' },
  cancelled: { text: 'Cancelled', dot: '' },
  rolling: { text: 'Going live', dot: 'navy pulse' },
  live: { text: 'Live', dot: 'green' },
  failed: { text: 'Not published', dot: 'red' },
}

/** What became of the app's newest release: in review, changes requested, live, or stopped. */
function ReleasePage() {
  const router = useRouter()
  const { appId } = Route.useParams()
  const { ws, release } = Route.useLoaderData()
  const reload = () => router.invalidate()

  // A review and a rollout both end without the owner doing anything, so keep looking.
  const waiting = release?.status === 'rolling' ? 2000 : release?.status === 'review' ? 10_000 : null
  useEffect(() => {
    if (!waiting) return
    const timer = setInterval(() => void router.invalidate(), waiting)
    return () => clearInterval(timer)
  }, [waiting, router])

  const props = release && { appId, name: ws.app.name, release, reload }
  return (
    <div className="wk rel">
      <header className="wk-top">
        <div className="l" style={{ maxWidth: 'none' }}>
          <Link to="/" className="wk-name" title="All apps">
            <img src="/icon.png" alt="" />
            <span>{ws.app.name}</span>
          </Link>
          {release && (
            <span className="wk-state" data-testid="release-state">
              <span className={`dot ${label[release.status].dot}`} />
              {label[release.status].text}
            </span>
          )}
          <Link to="/apps/$appId" params={{ appId }} className="small" style={{ marginLeft: 'auto', marginRight: 4, textDecoration: 'none' }}>
            Back to workspace
          </Link>
        </div>
      </header>
      <main>
        {!props ? (
          <div className="rel-box">
            <h1>Not published yet</h1>
            <p className="lead">Press Publish in the workspace when your app is ready for customers.</p>
            <div className="rel-acts">
              <Link className="b bp" to="/apps/$appId" params={{ appId }}>
                Back to workspace
              </Link>
            </div>
          </div>
        ) : release.status === 'review' ? (
          <InReview {...props} />
        ) : release.status === 'changes' || release.status === 'rejected' ? (
          <ReviewerSaid {...props} />
        ) : release.status === 'live' ? (
          <Published {...props} />
        ) : (
          <Outcome {...props} />
        )}
      </main>
    </div>
  )
}
