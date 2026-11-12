import type { User } from '@app/shared'
import { AuthLayout, Button, Heading, Input, SignInForm, Text, VerifyOtpForm } from '@app/ui'
import { useState, type FormEvent } from 'react'
import { Navigate, useSearchParams } from 'react-router'
import manifest from '../../../../manifest.json'
import { api, type ApiError } from '../lib/api'
import { useSession } from '../lib/session'

// Sign-in names what went wrong with a code; these are the salon's words for each.
const problems: Record<string, string> = {
  INVALID_PHONE_NUMBER: 'Use the international form, such as +27821234567',
  INVALID_OTP: 'That code is not right. Check it and try again.',
  OTP_EXPIRED: 'That code has expired. Ask for a new one.',
  OTP_NOT_FOUND: 'That code has expired. Ask for a new one.',
  TOO_MANY_ATTEMPTS: 'Too many wrong tries. Ask for a new code.',
}

/** Sign in with a code sent by SMS. A first-time customer is asked for their name once the code checks out. */
export default function SignIn() {
  const { user, setUser } = useSession()
  const [params] = useSearchParams()
  // Only ever go back to a page of this app.
  const next = params.get('next')?.startsWith('/') ? params.get('next')! : '/my-bookings'

  const [phone, setPhone] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)

  const attempt = async (work: () => Promise<void>) => {
    setBusy(true)
    setError(undefined)
    try {
      await work()
    } catch (err) {
      const { status, code, message } = err as ApiError
      setError(status === 429 ? 'Too many tries. Wait a minute and try again.' : (problems[code] ?? message))
    } finally {
      setBusy(false)
    }
  }

  const sendCode = (to: string) =>
    attempt(async () => {
      await api('/api/auth/phone-number/send-otp', { body: { phoneNumber: to } })
      setPhone(to)
    })

  const checkCode = (code: string) =>
    attempt(async () => {
      await api('/api/auth/phone-number/verify', { body: { phoneNumber: phone, code } })
      const res = await api<{ user: User }>('/api/auth/me')
      setUser(res.user)
    })

  const saveName = (event: FormEvent) => {
    event.preventDefault()
    if (!name.trim()) return setError('Enter your name.')
    void attempt(async () => {
      const res = await api<{ user: User }>('/api/me', { method: 'PATCH', body: { name } })
      setUser(res.user)
    })
  }

  if (user === undefined) return null
  if (user?.name) return <Navigate to={next} replace />

  return (
    <AuthLayout variant="centered" brand={manifest.name} privacyHref="/privacy">
      {user ? (
        <form className="flex flex-col gap-4" noValidate onSubmit={saveName}>
          <Heading level={1}>One last thing</Heading>
          <Text tone="muted">Tell us your name, so your stylist knows who to expect.</Text>
          <Input
            label="Your name"
            name="name"
            autoComplete="name"
            autoFocus
            value={name}
            onChange={(event) => setName(event.target.value)}
            error={error}
          />
          <Button type="submit" loading={busy}>
            Continue
          </Button>
        </form>
      ) : phone ? (
        <VerifyOtpForm
          destination={phone}
          error={error}
          loading={busy}
          onSubmit={checkCode}
          onResend={() => sendCode(phone)}
          onBack={() => {
            setPhone(null)
            setError(undefined)
          }}
        />
      ) : (
        <SignInForm
          methods={['phone']}
          title="Sign in"
          description="We'll text you a code. No password needed."
          error={error}
          loading={busy}
          onPhoneSubmit={sendCode}
        />
      )}
    </AuthLayout>
  )
}
