import { Link, createFileRoute, redirect, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { BackIcon } from '../components/BackIcon'
import { FlowBar } from '../components/FlowBar'
import { Problem } from '../components/Problem'
import { PlanEstimate } from '../features/plan/components/PlanEstimate'
import { PlanSteps } from '../features/plan/components/PlanSteps'
import { ApiError, api, type AppDetail, type Plan } from '../lib/api'
import { useAction } from '../lib/hooks'

export const Route = createFileRoute('/_app/apps/$appId/plan')({
  loader: async ({ params }) => {
    const [app, plan] = await Promise.all([
      api<AppDetail>(`/apps/${params.appId}`),
      api<Plan>(`/apps/${params.appId}/plan`).catch((err) => {
        // No plan yet: the brief comes first.
        if (err instanceof ApiError && err.code === 'no_plan') throw redirect({ to: '/apps/$appId/brief', params })
        throw err
      }),
    ])
    return { app, plan }
  },
  component: BuildPlan,
})

function BuildPlan() {
  const router = useRouter()
  const { appId } = Route.useParams()
  const loaded = Route.useLoaderData()
  const { me } = Route.useRouteContext()
  const [plan, setPlan] = useState(loaded.plan)
  const action = useAction()
  const approved = plan.status === 'approved'
  const canEdit = loaded.app.canEdit && !approved

  const toggle = (key: string, removed: boolean) => action.run(async () => setPlan(await api<Plan>(`/apps/${appId}/plan/steps/${key}`, { body: { removed } })))

  const approve = async () => {
    const ok = await action.run(async () => setPlan(await api<Plan>(`/apps/${appId}/plan/approve`, { method: 'POST' })))
    if (!ok) return
    // The apps list shows this app differently now.
    await router.invalidate()
    await router.navigate({ to: '/apps/$appId', params: { appId } })
  }

  return (
    <div className="page">
      <FlowBar
        deletable={me.role === 'owner' && loaded.app.stage !== 'approved' ? { id: loaded.app.id, name: loaded.app.name } : null}
        title={loaded.app.name}
        step="plan"
        back={
          <Link to="/apps/$appId/design" params={{ appId }} className="back" aria-label="Back to Design">
            <BackIcon />
          </Link>
        }
      />
      <div className="scroll">
        <div className="plan">
          <main>
            <h1>Build Steps</h1>
            <p className="mut" style={{ marginTop: 6 }}>
              {approved
                ? 'Approved! The build steps run in this order.'
                : 'Built in this order. Remove build steps you don’t need to use less of your build usage.'}
            </p>

            <PlanSteps steps={plan.steps} canEdit={canEdit} busy={action.busy} onToggle={toggle} />
            <div style={{ marginTop: 16 }}>
              <Problem>{action.error}</Problem>
            </div>
          </main>

          <PlanEstimate appId={appId} plan={plan} canEdit={canEdit} busy={action.busy} onApprove={approve} />
        </div>
      </div>
    </div>
  )
}
