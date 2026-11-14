import { Link } from '@tanstack/react-router'
import type { Plan } from '../../../lib/api'

/** The plan's share of the month's building, and the button that approves it. */
export function PlanEstimate({ appId, plan, canEdit, busy, onApprove }: { appId: string; plan: Plan; canEdit: boolean; busy: boolean; onApprove: () => void }) {
  const approved = plan.status === 'approved'
  return (
    <aside className="estimate">
      <p className="small" style={{ color: 'var(--subtle)' }}>
        {approved ? 'Approved' : 'Estimate'}
      </p>
      <p className="total" data-testid="plan-total">
        About {Math.max(1, plan.share)}% <span>of this month’s build usage</span>
      </p>
      <p className="rule">If a build step turns out bigger than planned, we ask you first.</p>
      {!approved && !plan.blocked && plan.tight && (
        <p className="note note-ok" style={{ marginTop: 12 }} data-testid="plan-tight">
          {plan.tight}
        </p>
      )}
      {approved ? (
        <Link className="b bp b-lg" style={{ marginTop: 16 }} to="/apps/$appId" params={{ appId }}>
          Open builder
        </Link>
      ) : (
        canEdit &&
        (plan.blocked ? (
          <>
            <p className="note note-bad" style={{ marginTop: 16 }}>
              {plan.blocked}
            </p>
            <Link className="b b-lg" style={{ marginTop: 12 }} to="/billing" search={{ tab: 'usage' }}>
              See usage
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
