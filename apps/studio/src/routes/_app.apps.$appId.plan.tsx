import { Link, createFileRoute, redirect, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { ApiError, api, type AppDetail, type Plan } from '../lib/api'
import { BackIcon, FlowBar, Icon, Problem, credits, useAction } from '../lib/ui'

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
  const [plan, setPlan] = useState(loaded.plan)
  const action = useAction()
  const approved = plan.status === 'approved'
  const canEdit = loaded.app.canEdit && !approved

  const toggle = (key: string, removed: boolean) =>
    action.run(async () => setPlan(await api<Plan>(`/apps/${appId}/plan/steps/${key}`, { body: { removed } })))

  const approve = async () => {
    const ok = await action.run(async () => setPlan(await api<Plan>(`/apps/${appId}/plan/approve`, { method: 'POST' })))
    // The header's balance and the apps list both show this app differently now.
    if (ok) await router.invalidate()
  }

  return (
    <div className="page">
      <FlowBar
        title={loaded.app.name}
        step="plan"
        back={
          <Link to="/apps/$appId/brief" params={{ appId }} className="back" aria-label="Back to the brief">
            <BackIcon />
          </Link>
        }
      />
      <div className="plan">
        <main>
          <h1>Build plan</h1>
          <p className="mut" style={{ marginTop: 6 }}>
            {approved ? 'Approved. Each step has its credit budget.' : 'Built in this order. Remove anything you don’t need.'}
          </p>

          <ol className="steps">
            {plan.steps.map((step, i) => (
              <li key={step.key} className={step.removed ? 'off' : undefined} data-step={step.key}>
                <span className="n">{i + 1}</span>
                <span style={{ minWidth: 0 }}>
                  <b>{step.title}</b>
                  <small>{step.detail}</small>
                </span>
                <span className="cr">{step.removed ? '—' : (step.budget ?? step.estimate)}</span>
                {canEdit && !step.fixed ? (
                  <button
                    className="icon-b"
                    aria-label={`${step.removed ? 'Restore' : 'Remove'} ${step.title}`}
                    disabled={action.busy}
                    onClick={() => toggle(step.key, !step.removed)}
                  >
                    <Icon name={step.removed ? 'restore' : 'close'} size={15} />
                  </button>
                ) : (
                  <span />
                )}
              </li>
            ))}
          </ol>
          <div style={{ marginTop: 16 }}>
            <Problem>{action.error}</Problem>
          </div>
        </main>

        <aside className="estimate">
          <p className="small" style={{ color: 'var(--subtle)' }}>
            {approved ? 'Budget' : 'Estimate'}
          </p>
          <p className="total" data-testid="plan-total">
            {credits(plan.total)} <span>credits</span>
          </p>
          <p className="small" style={{ marginTop: 4, color: 'var(--subtle)' }}>
            Balance {credits(plan.balance)}
          </p>
          <p className="rule">If a step needs more, we ask first.</p>
          {approved ? (
            <Link className="b b-lg" style={{ marginTop: 16 }} to="/">
              Back to your apps
            </Link>
          ) : (
            canEdit && (
              <button className="b bp b-lg" style={{ marginTop: 16 }} disabled={action.busy} onClick={approve}>
                Approve and build
              </button>
            )
          )}
        </aside>
      </div>
    </div>
  )
}
