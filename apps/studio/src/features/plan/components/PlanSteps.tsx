import { Icon } from '../../../components/Icon'
import type { PlanStep } from '../../../lib/api'

/** The steps of the build plan in the order they are built, each with its credits. A step that is not fixed can be removed and put back. */
export function PlanSteps({
  steps,
  canEdit,
  busy,
  onToggle,
}: {
  steps: PlanStep[]
  canEdit: boolean
  busy: boolean
  onToggle: (key: string, removed: boolean) => void
}) {
  return (
    <ol className="steps">
      {steps.map((step, i) => (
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
              disabled={busy}
              onClick={() => onToggle(step.key, !step.removed)}
            >
              <Icon name={step.removed ? 'restore' : 'close'} size={15} />
            </button>
          ) : (
            <span />
          )}
        </li>
      ))}
    </ol>
  )
}
