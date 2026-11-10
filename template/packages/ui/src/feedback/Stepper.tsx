import type { ReactNode } from 'react'
import { cn } from '../foundations/cn'
import { Icon } from '../foundations/Icon'

export type StepItem = {
  label: string
  /** A second, quieter line under the label. */
  description?: ReactNode
}

export type StepperProps = {
  steps: StepItem[]
  /** The step being worked on, counting from 0. The steps before it are drawn as done. */
  current: number
  'aria-label'?: string
  className?: string
}

/**
 * Shows where someone is in a task with a fixed order of steps, such as a booking.
 * It only shows: the app moves between the steps.
 */
export function Stepper({ steps, current, 'aria-label': label = 'Progress', className }: StepperProps) {
  return (
    <ol aria-label={label} className={cn('k-steps', className)}>
      {steps.map((step, index) => {
        const done = index < current
        const active = index === current
        return (
          <li
            key={index}
            aria-current={active ? 'step' : undefined}
            className={cn('k-step', done && 'k-step--done', active && 'k-step--current')}
          >
            <span className="k-stepn" aria-hidden="true">
              {done ? <Icon name="check" size={14} /> : index + 1}
            </span>
            <span>
              {done && <span className="k-sr">Done: </span>}
              {step.label}
              {step.description != null && <span className="k-step-desc">{step.description}</span>}
            </span>
            {index < steps.length - 1 && <span className="k-line" aria-hidden="true" />}
          </li>
        )
      })}
    </ol>
  )
}
