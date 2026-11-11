import { useRouter } from '@tanstack/react-router'
import { useState, type FormEvent } from 'react'
import { api } from '../../../lib/api'
import { useAction } from '../../../lib/hooks'
import { CodeStep } from './CodeStep'
import { EmailStep } from './EmailStep'

/** Signing in: an email address, then the code sent to it. `invite` is the code a link brought along. */
export function SignInForm({ invite }: { invite?: string }) {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [inviteCode, setInviteCode] = useState(invite ?? '')
  const [code, setCode] = useState('')
  /** Null until a code has been sent to this address. */
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const action = useAction()

  const sendCode = () =>
    action.run(async () => {
      await api('/auth/start', { body: { email, inviteCode: inviteCode || undefined } })
      setSentTo(email.trim())
      setCode('')
    })

  const start = async (e: FormEvent) => {
    e.preventDefault()
    setNotice(null)
    await sendCode()
  }

  const verify = async (e: FormEvent) => {
    e.preventDefault()
    setNotice(null)
    const ok = await action.run(() => api('/auth/verify', { body: { email: sentTo, code } }))
    if (ok) await router.navigate({ to: '/' })
  }

  const requestAccess = async () => {
    setNotice(null)
    if (!email.trim()) return action.setError('Type your email address first, then request access.')
    const ok = await action.run(() => api('/auth/waitlist', { body: { email } }))
    if (ok) setNotice('Thanks. You are on the list, and we will email you when there is a place.')
  }

  return sentTo === null ? (
    <EmailStep
      email={email}
      inviteCode={inviteCode}
      busy={action.busy}
      error={action.error}
      notice={notice}
      onEmail={setEmail}
      onInviteCode={setInviteCode}
      onSubmit={start}
      onRequestAccess={requestAccess}
    />
  ) : (
    <CodeStep
      sentTo={sentTo}
      code={code}
      busy={action.busy}
      error={action.error}
      notice={notice}
      onCode={setCode}
      onSubmit={verify}
      onOtherEmail={() => setSentTo(null)}
      onNewCode={async () => (await sendCode()) && setNotice('We sent a new code.')}
    />
  )
}
