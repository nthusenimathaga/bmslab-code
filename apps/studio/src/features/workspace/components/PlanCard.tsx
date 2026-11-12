import type { PlanProgress } from '@bms/shared/workspace'
import { useState } from 'react'
import { Icon } from '../../../components/Icon'

const stepDot = { pending: 'dot', building: 'dot navy', done: 'dot green', failed: 'dot red' } as const

/** How far the build plan is. Opens to show every step. */
export function PlanCard({ plan }: { plan: PlanProgress }) {
  const [open, setOpen] = useState(false)
  const failed = plan.stopped && plan.steps.some((s) => s.key === plan.current?.key && s.status === 'failed')
  const share = (steps: number) => `${plan.total ? (steps / plan.total) * 100 : 0}%`
  return (
    <div className="plan-card" data-testid="plan-card">
      <button aria-expanded={open} onClick={() => setOpen(!open)}>
        <b>
          Build steps · {plan.done} of {plan.total}
        </b>
        {plan.current && plan.stopped ? (
          <span className={failed ? 'bad' : undefined}>
            <span className={failed ? 'dot red' : 'dot orange'} />
            {plan.current.title} stopped
          </span>
        ) : (
          <span>{plan.current ? `Now: ${plan.current.title}` : plan.total > 0 && plan.done >= plan.total ? 'All build steps finished!' : ''}</span>
        )}
        <Icon name={open ? 'chevronUp' : 'chevronDown'} size={14} />
      </button>
      <div className="bar">
        <span style={{ width: share(plan.done) }} />
        {failed && <span className="bad" style={{ width: share(1) }} />}
      </div>
      {open && (
        <ol>
          {plan.steps.map((step) => (
            <li key={step.key} className={step.status === 'building' ? 'now' : undefined}>
              <span className={stepDot[step.status]} />
              {step.title}
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}
