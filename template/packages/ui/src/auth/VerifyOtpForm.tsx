import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react'
import { Button } from '../atoms/Button'
import { Alert } from '../feedback/Alert'
import { cn } from '../foundations/cn'
import { Icon } from '../foundations/Icon'
import { OtpInput } from '../inputs/OtpInput'
import { formatCountdown, maskDestination, secondsLeft } from './fields'
import { useFocusInvalid } from './useFocusInvalid'

export type VerifyOtpFormProps = {
  /**
   * Where the code was sent. A phone number is shown with its middle hidden (082 *** 4567);
   * an email address, or a number the app has already masked, is shown as given.
   */
  destination: string
  /** Called with the six digits, when the last one is entered or Verify is pressed. */
  onSubmit: (code: string) => void
  /** Adds the Resend link and is called when it is pressed. The countdown then starts again. */
  onResend?: () => void
  /** Seconds before the code may be sent again. The form counts down by itself. */
  resendIn?: number
  /** Adds "send via WhatsApp" beside Resend. Leave out while the app does not send codes by WhatsApp. */
  onWhatsApp?: () => void
  /** A message from the app, such as a wrong or expired code. Shown above the boxes. */
  error?: ReactNode
  /** Shows the Verify button as busy and holds back a second submit. */
  loading?: boolean
  /** Adds a Back link, for going back to change the number. */
  onBack?: () => void
  /** Defaults to "Check your phone", or "Check your email" when the destination is an email address. */
  title?: ReactNode
  /** Puts the cursor in the first box when the page opens. */
  autoFocus?: boolean
  className?: string
}

const codeLength = 6

/** Checks the six-digit code sent to a phone or an email address. */
export function VerifyOtpForm({
  destination,
  onSubmit,
  onResend,
  resendIn = 60,
  onWhatsApp,
  error,
  loading = false,
  onBack,
  title,
  autoFocus = true,
  className,
}: VerifyOtpFormProps) {
  const titleId = useId()
  const { form, fail } = useFocusInvalid()
  const [code, setCode] = useState<string | null>(null)
  const [tried, setTried] = useState(false)
  const [left, setLeft] = useState(resendIn)
  const [seen, setSeen] = useState(resendIn)
  // Counts the times the code was sent again, so each one starts a new countdown.
  const [round, setRound] = useState(0)

  if (resendIn !== seen) {
    setSeen(resendIn)
    setLeft(resendIn)
  }

  // Counts down against the clock, so a tab that was asleep still shows the right time.
  useEffect(() => {
    if (resendIn <= 0) return
    const until = Date.now() + resendIn * 1000
    const timer = setInterval(() => {
      const next = secondsLeft(until, Date.now())
      setLeft(next)
      if (next === 0) clearInterval(timer)
    }, 1000)
    return () => clearInterval(timer)
  }, [resendIn, round])

  const byEmail = destination.includes('@')
  const waiting = left > 0

  function send(entered: string) {
    if (!loading) onSubmit(entered)
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    setTried(true)
    if (code === null) return fail()
    send(code)
  }

  function resend() {
    if (waiting) return
    setLeft(resendIn)
    setRound(round + 1)
    onResend?.()
  }

  return (
    <form
      ref={form}
      className={cn('k-auth-form', 'k-auth-form--center', className)}
      aria-labelledby={titleId}
      noValidate
      onSubmit={submit}
    >
      <span className="k-auth-icon">
        <Icon name={byEmail ? 'mail' : 'mobile'} size={20} />
      </span>
      <h1 className="k-auth-title" id={titleId}>
        {title ?? (byEmail ? 'Check your email' : 'Check your phone')}
      </h1>
      <p className="k-auth-sub">
        We sent a {codeLength}-digit code to
        <br />
        <b className="k-auth-strong">{maskDestination(destination)}</b>
      </p>
      {error ? <Alert tone="danger">{error}</Alert> : null}

      <OtpInput
        label="Code"
        hideLabel
        length={codeLength}
        name="code"
        required
        autoFocus={autoFocus}
        onChange={setCode}
        onComplete={send}
        error={tried && code === null ? `Enter all ${codeLength} digits of the code` : undefined}
      />
      <Button type="submit" className="k-auth-btn" loading={loading}>
        Verify
      </Button>

      {onResend && (
        <p className="k-auth-note">
          {byEmail ? 'No email?' : 'No SMS?'}{' '}
          {/* Not `disabled`, so the link keeps the focus when the countdown starts again under it. */}
          <button type="button" className="k-auth-link" aria-disabled={waiting || undefined} onClick={resend}>
            Resend
          </button>
          {waiting && (
            <>
              {' '}
              in <span className="k-auth-count">{formatCountdown(left)}</span>
            </>
          )}
          {onWhatsApp && (
            <>
              {' '}
              or{' '}
              <button type="button" className="k-auth-link" onClick={onWhatsApp}>
                send via WhatsApp
              </button>
            </>
          )}
        </p>
      )}

      {onBack && (
        <button type="button" className="k-auth-back" onClick={onBack}>
          <Icon name="chevron-left" size={14} />
          Back
        </button>
      )}
    </form>
  )
}
