import { useId, useState, type FormEvent, type ReactNode } from 'react'
import { Button } from '../atoms/Button'
import { Checkbox } from '../atoms/Checkbox'
import { Input } from '../atoms/Input'
import { Alert } from '../feedback/Alert'
import { cn } from '../foundations/cn'
import { KitLink } from '../foundations/KitProvider'
import { PhoneInput } from '../inputs/PhoneInput'
import { isEmail } from './fields'
import { useFocusInvalid } from './useFocusInvalid'

/** What a person filled in to create an account. */
export type SignUpValues = {
  firstName: string
  surname: string
  /** The mobile number in E.164 form (+27821234567). */
  phone: string
  /** Null when the email was left empty. */
  email: string | null
}

export type SignUpFormProps = {
  /** Called only once every field is valid and the privacy consent is ticked. */
  onSubmit: (values: SignUpValues) => void
  /** The privacy notice the consent tick links to. */
  privacyHref: string
  /** The terms page. With it, the consent tick also covers the Terms. */
  termsHref?: string
  /** The business that will hold the person's details, named in the consent wording. Without it the wording says "us". */
  brand?: string
  /** A message from the app, such as a number that already has an account. Shown above the fields. */
  error?: ReactNode
  /** Shows the submit button as busy and holds back a second submit. */
  loading?: boolean
  /** The sign-in page. Adds "Already have an account? Sign in" at the foot. */
  signInHref?: string
  title?: ReactNode
  className?: string
}

/** Create an account: name, mobile number, an optional email, and the privacy consent POPIA asks for. */
export function SignUpForm({
  onSubmit,
  privacyHref,
  termsHref,
  brand,
  error,
  loading = false,
  signInHref,
  title = 'Create your account',
  className,
}: SignUpFormProps) {
  const id = useId()
  const titleId = `${id}-title`
  const consentErrorId = `${id}-consent-error`
  const { form, fail } = useFocusInvalid()
  const [firstName, setFirstName] = useState('')
  const [surname, setSurname] = useState('')
  const [phone, setPhone] = useState<string | null>(null)
  const [email, setEmail] = useState('')
  const [consent, setConsent] = useState(false)
  // Fields show their messages only once a submit has been tried.
  const [tried, setTried] = useState(false)

  const problems = {
    firstName: firstName.trim() === '' ? 'Enter your first name' : undefined,
    surname: surname.trim() === '' ? 'Enter your surname' : undefined,
    phone: phone === null ? 'Enter your full mobile number' : undefined,
    email: email.trim() !== '' && !isEmail(email) ? 'Enter a full email address, or leave this empty' : undefined,
    consent: !consent ? 'Tick the box to agree before you create your account' : undefined,
  }
  const shown: Partial<typeof problems> = tried ? problems : {}

  function submit(event: FormEvent) {
    event.preventDefault()
    if (loading) return
    setTried(true)
    if (phone === null || Object.values(problems).some(Boolean)) return fail()
    onSubmit({
      firstName: firstName.trim(),
      surname: surname.trim(),
      phone,
      email: email.trim() || null,
    })
  }

  return (
    <form ref={form} className={cn('k-auth-form', className)} aria-labelledby={titleId} noValidate onSubmit={submit}>
      <h1 className="k-auth-title" id={titleId}>
        {title}
      </h1>
      {error ? <Alert tone="danger">{error}</Alert> : null}

      <div className="k-auth-names">
        <Input
          label="First name"
          name="firstName"
          autoComplete="given-name"
          required
          value={firstName}
          onChange={(event) => setFirstName(event.target.value)}
          error={shown.firstName}
        />
        <Input
          label="Surname"
          name="surname"
          autoComplete="family-name"
          required
          value={surname}
          onChange={(event) => setSurname(event.target.value)}
          error={shown.surname}
        />
      </div>
      <PhoneInput label="Mobile number" name="phone" required onChange={setPhone} error={shown.phone} />
      <Input
        label="Email"
        optional
        type="email"
        name="email"
        autoComplete="email"
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        error={shown.email}
      />

      <div className="k-auth-consent-field">
        <Checkbox
          className="k-auth-consent"
          name="consent"
          required
          checked={consent}
          onChange={(event) => setConsent(event.target.checked)}
          aria-invalid={shown.consent ? true : undefined}
          aria-describedby={shown.consent ? consentErrorId : undefined}
          // One element, so the row lays the wording out as a single block beside the box.
          label={
            <span>
              I agree to{' '}
              {termsHref !== undefined && (
                <>
                  the <KitLink href={termsHref}>Terms</KitLink> and to{' '}
                </>
              )}
              {brand ?? 'us'} processing my details as set out in the{' '}
              <KitLink href={privacyHref}>Privacy notice</KitLink>.
            </span>
          }
        />
        {shown.consent && (
          <span className="k-err" id={consentErrorId}>
            {shown.consent}
          </span>
        )}
      </div>

      <Button type="submit" className="k-auth-btn" loading={loading}>
        Create account
      </Button>

      {signInHref !== undefined && (
        <p className="k-auth-alt">
          Already have an account? <KitLink href={signInHref}>Sign in</KitLink>
        </p>
      )}
    </form>
  )
}
