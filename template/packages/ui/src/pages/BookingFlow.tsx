import { useEffect, useRef, type FormEvent, type ReactNode } from 'react'
import { Button } from '../atoms/Button'
import { cn } from '../foundations/cn'
import { stepProgress, type BookingStep } from './bookingSteps'

export type BookingFlowProps = {
  /** The steps of the booking, in order. */
  steps: BookingStep[]
  /** The `id` of the step being shown. */
  current: string
  /** The heading of the step being shown. The step's label when left out. */
  title?: ReactNode
  /** What has been chosen so far, as one quiet line under the heading: "Knotless braids · 4 h · R1 250". */
  summary?: ReactNode
  /** Called by the back button. The button is left out on the first step, and when this is not given. */
  onBack?: () => void
  /** Called by the continue button, and when Enter is pressed in a field. */
  onContinue: () => void
  /** Turn off until the step has what it needs, such as a chosen time. */
  canContinue?: boolean
  /** The continue button's text. Change it on the last step: "Pay deposit", "Confirm booking". */
  continueLabel?: string
  backLabel?: string
  /** Shows the continue button as busy while the step is saved or the next one is fetched. */
  loading?: boolean
  /** Writes the step count: "Step 2 of 4". */
  stepText?: (step: number, total: number) => string
  className?: string
  /** The step being shown: a `SlotPicker`, a list of services, the client's details. */
  children: ReactNode
}

const defaultStepText = (step: number, total: number) => `Step ${step} of ${total}`

/**
 * The public booking flow, one step at a time: how far along, the step's heading, what has been
 * chosen so far, the step itself, then Back and Continue. The parent holds which step is shown and
 * everything chosen; this only draws it. When the step changes, the focus moves to the new heading.
 */
export function BookingFlow({
  steps,
  current,
  title,
  summary,
  onBack,
  onContinue,
  canContinue = true,
  continueLabel = 'Continue',
  backLabel = 'Back',
  loading = false,
  stepText = defaultStepText,
  className,
  children,
}: BookingFlowProps) {
  const progress = stepProgress(steps, current)
  const heading = useRef<HTMLHeadingElement>(null)
  const shown = useRef(current)

  // A new step is announced, and starts from its top, by moving the focus to its heading.
  useEffect(() => {
    if (shown.current === current) return
    shown.current = current
    heading.current?.focus()
  }, [current])

  function submit(event: FormEvent) {
    event.preventDefault()
    if (canContinue && !loading) onContinue()
  }

  return (
    <form className={cn('k-booking', className)} onSubmit={submit}>
      <div className="k-booking-progress" aria-hidden="true">
        {/* The width is the one value that has to be set here: it is the progress itself. */}
        <span style={{ width: `${progress.percent}%` }} />
      </div>

      <div className="k-booking-head">
        {progress.total > 0 && <p className="k-booking-step">{stepText(progress.number, progress.total)}</p>}
        <h1 ref={heading} tabIndex={-1} className="k-page-title k-booking-title">
          {title ?? steps[progress.index]?.label}
        </h1>
        {summary != null && <div className="k-booking-summary">{summary}</div>}
      </div>

      <div className="k-booking-body">{children}</div>

      <div className="k-booking-actions">
        {onBack && !progress.first && (
          <Button variant="secondary" size="lg" disabled={loading} onClick={onBack}>
            {backLabel}
          </Button>
        )}
        <Button type="submit" size="lg" className="k-booking-continue" disabled={!canContinue} loading={loading}>
          {continueLabel}
        </Button>
      </div>
    </form>
  )
}
