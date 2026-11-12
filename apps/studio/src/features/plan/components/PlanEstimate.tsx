import { Link } from '@tanstack/react-router'
import type { Plan } from '../../../lib/api'
import { credits } from '../../../lib/format'

/** What the plan costs beside what the workspace has, and the button that approves it. */
export function PlanEstimate({
  appId,
  plan,
  canEdit,
  busy,
  onApprove,
}: {
  appId: string
  plan: Plan
  canEdit: boolean
  busy: boolean
  onApprove: () => void
}) {
  const approved = plan.status === 'approved'
  const short = !approved && plan.total > plan.balance
  return (
    <aside className="estimate">
      <p className="small" style={{ color: 'var(--subtle)' }}>
        {approved ? 'Credit Limit' : 'Estimated Credits'}
      </p>
      <p className="total" data-testid="plan-total">
        {credits(plan.total)} <span>credits</span>
      </p>
      <p className="small" style={{ marginTop: 4, color: 'var(--subtle)' }}>
        Credits left {credits(plan.balance)}
      </p>
      <p className="rule">If a build step needs more credits, we ask you first.</p>
      {approved ? (
        <Link className="b bp b-lg" style={{ marginTop: 16 }} to="/apps/$appId" params={{ appId }}>
          Open builder
        </Link>
      ) : (
        canEdit &&
        (short ? (
          <>
            <p className="note note-bad" style={{ marginTop: 16 }}>
              These build steps need {credits(plan.total - plan.balance)} more credits than you have. Top up, or remove a build step you can do without.
            </p>
            <Link className="b bp b-lg" style={{ marginTop: 12 }} to="/billing">
              Top up
            </Link>
          </>
        ) : (
          <button className="b bp b-lg" style={{ marginTop: 16 }} disabled={busy} onClick={onApprove}>
            Approve & Build
          </button>
        ))
      )}
      <p className="small" style={{ marginTop: 12, textAlign: 'center' }}>
        <Link className="mut" to="/apps/$appId" params={{ appId }} search={{ mode: 'plan' }}>
          Ask a question
        </Link>
      </p>
    </aside>
  )
}
