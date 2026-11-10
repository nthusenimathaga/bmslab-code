import { createFileRoute, redirect, useRouter } from '@tanstack/react-router'
import { useState, type FormEvent } from 'react'
import { api, loadMe } from '../lib/api'
import { Problem, useAction } from '../lib/ui'

export const Route = createFileRoute('/signin')({
  ssr: false,
  validateSearch: (search): { invite?: string } => (typeof search.invite === 'string' ? { invite: search.invite } : {}),
  beforeLoad: async () => {
    if (await loadMe()) throw redirect({ to: '/' })
  },
  component: SignIn,
})

function SignIn() {
  const router = useRouter()
  const { invite } = Route.useSearch()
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

  return (
    <div className="split">
      <section className="split-form">
        <img src="/logo.png" alt="BMS Lab" style={{ height: 26, width: 'auto', alignSelf: 'flex-start' }} />
        <div className="middle">
          {sentTo === null ? (
            <form onSubmit={start}>
              <div style={{ marginBottom: 8 }}>
                <h1>Sign in</h1>
                <p className="mut" style={{ marginTop: 6 }}>
                  BMS Lab is invite only.
                </p>
              </div>
              <label className="lab">
                Email
                <input className="in" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
              </label>
              <label className="lab">
                Invite code
                <input
                  className="in invite-in"
                  type="text"
                  autoComplete="off"
                  placeholder="BMS-XXXX-XXXX"
                  aria-describedby="invite-help"
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value)}
                />
                <span id="invite-help" className="sub" style={{ fontWeight: 400 }}>
                  Only needed the first time you sign in.
                </span>
              </label>
              <Problem>{action.error}</Problem>
              {notice && <p className="note note-ok">{notice}</p>}
              <button className="b bp b-lg" style={{ marginTop: 4 }} disabled={action.busy}>
                Continue
              </button>
              <p className="small" style={{ color: 'var(--subtle)' }}>
                No invite?{' '}
                <button type="button" className="link" style={{ fontWeight: 400, textDecoration: 'underline' }} onClick={requestAccess}>
                  Request access
                </button>
              </p>
            </form>
          ) : (
            <form onSubmit={verify}>
              <div style={{ marginBottom: 8 }}>
                <h1>Check your email</h1>
                <p className="mut" style={{ marginTop: 6 }}>
                  We sent a 6-digit code to {sentTo}. It works for 10 minutes.
                </p>
              </div>
              <label className="lab">
                Code
                <input
                  className="in code-in"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  required
                  autoFocus
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                />
              </label>
              <Problem>{action.error}</Problem>
              {notice && <p className="note note-ok">{notice}</p>}
              <button className="b bp b-lg" style={{ marginTop: 4 }} disabled={action.busy || code.length !== 6}>
                Sign in
              </button>
              <p className="small row between" style={{ color: 'var(--subtle)' }}>
                <button type="button" className="link" style={{ fontWeight: 400 }} onClick={() => setSentTo(null)}>
                  Use a different email
                </button>
                <button
                  type="button"
                  className="link"
                  style={{ fontWeight: 400 }}
                  onClick={async () => (await sendCode()) && setNotice('We sent a new code.')}
                >
                  Send a new code
                </button>
              </p>
            </form>
          )}
        </div>
        <p className="sub">© 2026 BMS Lab</p>
      </section>

      <section className="split-art">
        <div className="tiles" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
        <p className="claim">Business software, planned with you and run in South Africa.</p>
        <p className="site">bmslab.co.za</p>
      </section>
    </div>
  )
}
