import { useId, useState, type FormEvent, type ReactNode } from 'react'
import { Button } from '../atoms/Button'
import { Divider } from '../atoms/Divider'
import { Input } from '../atoms/Input'
import { Alert } from '../feedback/Alert'
import { SegmentedControl } from '../feedback/SegmentedControl'
import { cn } from '../foundations/cn'
import { KitLink } from '../foundations/KitProvider'
import { PhoneInput } from '../inputs/PhoneInput'
import { isEmail } from './fields'
import { useFocusInvalid } from './useFocusInvalid'

export type SignInMethod = 'phone' | 'email'
export type SignInProvider = 'google' | 'whatsapp'
export type SignInEmailValues = { email: string; password: string }

export type SignInFormProps = {
  /** The ways to sign in. With both, a switch is drawn and the first one is shown first. */
  methods?: SignInMethod[]
  /** Called with the mobile number in E.164 form (+27821234567). The app sends the code and shows `VerifyOtpForm`. */
  onPhoneSubmit?: (phone: string) => void
  onEmailSubmit?: (values: SignInEmailValues) => void
  /** A message from the app, such as a wrong password. Shown above the fields. */
  error?: ReactNode
  /** Shows the submit button as busy and holds back a second submit. */
  loading?: boolean
  /** The forgot-password page. Adds "Forgot?" beside the password. */
  forgotHref?: string
  /** The sign-up page. Adds "New here? Create an account" at the foot. */
  signUpHref?: string
  /** Adds a "Continue with…" button for each one. None by default. */
  providers?: SignInProvider[]
  onProvider?: (provider: SignInProvider) => void
  title?: ReactNode
  /** One line under the title, such as "Sign in to manage your bookings." */
  description?: ReactNode
  className?: string
}

const methodLabel: Record<SignInMethod, string> = {
  phone: 'Mobile number',
  email: 'Email',
}

const providerLabel: Record<SignInProvider, string> = {
  google: 'Continue with Google',
  whatsapp: 'Continue with WhatsApp',
}

const defaultMethods: SignInMethod[] = ['phone', 'email']

/** Sign in with a code sent to a mobile number, or with an email address and password. */
export function SignInForm({
  methods = defaultMethods,
  onPhoneSubmit,
  onEmailSubmit,
  error,
  loading = false,
  forgotHref,
  signUpHref,
  providers = [],
  onProvider,
  title = 'Welcome back',
  description,
  className,
}: SignInFormProps) {
  const titleId = useId()
  const { form, fail } = useFocusInvalid()
  const [picked, setPicked] = useState<SignInMethod>()
  const [phone, setPhone] = useState<string | null>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  // Fields show their messages only once a submit has been tried.
  const [tried, setTried] = useState(false)

  const method = picked && methods.includes(picked) ? picked : (methods[0] ?? 'phone')
  const problems = {
    phone: phone === null ? 'Enter your full mobile number' : undefined,
    email: !isEmail(email) ? 'Enter a full email address' : undefined,
    password: password === '' ? 'Enter your password' : undefined,
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    if (loading) return
    setTried(true)
    if (method === 'phone') {
      if (phone === null) return fail()
      onPhoneSubmit?.(phone)
    } else {
      if (problems.email || problems.password) return fail()
      onEmailSubmit?.({ email: email.trim(), password })
    }
  }

  return (
    <form ref={form} className={cn('k-auth-form', className)} aria-labelledby={titleId} noValidate onSubmit={submit}>
      <h1 className="k-auth-title" id={titleId}>
        {title}
      </h1>
      {description != null && <p className="k-auth-sub">{description}</p>}
      {error ? <Alert tone="danger">{error}</Alert> : null}

      {methods.length > 1 && (
        <SegmentedControl
          className="k-auth-seg"
          aria-label="Sign in with"
          options={methods.map((value) => ({ value, label: methodLabel[value] }))}
          value={method}
          onChange={(next) => {
            setPicked(next)
            setTried(false)
          }}
        />
      )}

      {method === 'phone' ? (
        <>
          <PhoneInput
            label="Mobile number"
            name="phone"
            required
            defaultValue={phone}
            onChange={setPhone}
            error={tried ? problems.phone : undefined}
          />
          <Button type="submit" className="k-auth-btn" loading={loading}>
            Send code
          </Button>
        </>
      ) : (
        <>
          <Input
            label="Email"
            type="email"
            name="email"
            autoComplete="email"
            placeholder="you@example.co.za"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            error={tried ? problems.email : undefined}
          />
          {/* The link comes after the password in the page, so Tab goes from email to password to the link. */}
          <div className="k-auth-pass">
            <Input
              label="Password"
              type="password"
              name="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              error={tried ? problems.password : undefined}
            />
            {forgotHref !== undefined && (
              <KitLink href={forgotHref} className="k-auth-forgot" aria-label="Forgot your password?">
                Forgot?
              </KitLink>
            )}
          </div>
          <Button type="submit" className="k-auth-btn" loading={loading}>
            Sign in
          </Button>
        </>
      )}

      {providers.length > 0 && (
        <>
          <Divider>or</Divider>
          {providers.map((provider) => (
            <Button key={provider} variant="secondary" className="k-auth-btn" onClick={() => onProvider?.(provider)}>
              {providerLabel[provider]}
            </Button>
          ))}
        </>
      )}

      {signUpHref !== undefined && (
        <p className="k-auth-alt">
          New here? <KitLink href={signUpHref}>Create an account</KitLink>
        </p>
      )}
    </form>
  )
}
