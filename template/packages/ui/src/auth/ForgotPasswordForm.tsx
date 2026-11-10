import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Button } from '../atoms/Button'
import { Input } from '../atoms/Input'
import { Alert } from '../feedback/Alert'
import { cn } from '../foundations/cn'
import { Icon } from '../foundations/Icon'
import { KitLink } from '../foundations/KitProvider'
import { isEmail } from './fields'
import { useFocusInvalid } from './useFocusInvalid'

export type ForgotPasswordFormProps = {
  /** Called with the email address to send the reset link to. */
  onSubmit: (email: string) => void
  /** Set by the app once the link has been asked for. The form then shows the "Check your inbox" message. */
  sent?: boolean
  /** The address named in the sent message. Defaults to the one that was typed. */
  sentTo?: string
  /** How long the link works, as words: "30 minutes". Adds "It expires in 30 minutes." to the sent message. */
  expiresIn?: string
  /** Adds "Use a different email" to the sent message. The app sets `sent` back to false. */
  onDifferentEmail?: () => void
  /** The address the field starts with, such as the one typed on the sign-in page. */
  defaultEmail?: string
  /** A message from the app, such as the link failing to send. Shown above the field. */
  error?: ReactNode
  /** Shows the submit button as busy and holds back a second submit. */
  loading?: boolean
  /** The sign-in page. Adds "Back to sign in" at the foot. */
  signInHref?: string
  className?: string
}

/** Asks for a password reset link, then says the link is on its way. */
export function ForgotPasswordForm({
  onSubmit,
  sent = false,
  sentTo,
  expiresIn,
  onDifferentEmail,
  defaultEmail = '',
  error,
  loading = false,
  signInHref,
  className,
}: ForgotPasswordFormProps) {
  const titleId = useId()
  const { form, fail } = useFocusInvalid()
  const [email, setEmail] = useState(defaultEmail)
  const [tried, setTried] = useState(false)
  const field = useRef<HTMLInputElement>(null)
  const sentTitle = useRef<HTMLHeadingElement>(null)
  const wasSent = useRef(sent)

  // The two states swap whole, which would leave the focus on nothing. It follows to the new
  // heading, which is then read out, or back to the field.
  useEffect(() => {
    if (sent && !wasSent.current) sentTitle.current?.focus()
    if (!sent && wasSent.current) field.current?.focus()
    wasSent.current = sent
  }, [sent])

  const problem = !isEmail(email) ? 'Enter a full email address' : undefined
  const to = sentTo ?? email.trim()

  function submit(event: FormEvent) {
    event.preventDefault()
    if (loading) return
    setTried(true)
    if (problem) return fail()
    onSubmit(email.trim())
  }

  const back = signInHref !== undefined && (
    <KitLink href={signInHref} className="k-auth-back">
      <Icon name="chevron-left" size={14} />
      Back to sign in
    </KitLink>
  )

  if (sent) {
    return (
      <div className={cn('k-auth-form', className)}>
        <span className="k-auth-icon k-auth-icon--success">
          <Icon name="mail" size={20} />
        </span>
        <h1 className="k-auth-title" ref={sentTitle} tabIndex={-1}>
          Check your inbox
        </h1>
        <p className="k-auth-sub">
          If {to || 'that address'} has an account, a reset link is on its way.
          {expiresIn !== undefined && ` It expires in ${expiresIn}.`}
        </p>
        {onDifferentEmail && (
          <Button variant="secondary" className="k-auth-btn" onClick={onDifferentEmail}>
            Use a different email
          </Button>
        )}
        {back}
      </div>
    )
  }

  return (
    <form ref={form} className={cn('k-auth-form', className)} aria-labelledby={titleId} noValidate onSubmit={submit}>
      <h1 className="k-auth-title" id={titleId}>
        Reset your password
      </h1>
      <p className="k-auth-sub">Enter your email and we'll send you a link.</p>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <Input
        ref={field}
        label="Email"
        type="email"
        name="email"
        autoComplete="email"
        required
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        error={tried ? problem : undefined}
      />
      <Button type="submit" className="k-auth-btn" loading={loading}>
        Send reset link
      </Button>
      {back}
    </form>
  )
}
