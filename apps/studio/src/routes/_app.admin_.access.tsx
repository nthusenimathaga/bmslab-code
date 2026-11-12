import type { AdminAccess } from '@bms/shared/admin'
import { Link, createFileRoute, redirect, useRouter } from '@tanstack/react-router'
import { useState, type FormEvent } from 'react'
import { Problem } from '../components/Problem'
import { api } from '../lib/api'
import { useAction } from '../lib/hooks'
import { qrCode } from '../lib/qr'

// The team's second factor: asked for before the admin console opens.
export const Route = createFileRoute('/_app/admin_/access')({
  beforeLoad: ({ context }) => {
    if (!context.me.operator) throw redirect({ to: '/' })
  },
  loader: async () => {
    const access = await api<AdminAccess>('/admin/access')
    if (access.state === 'ok') throw redirect({ to: '/admin' })
    return access
  },
  component: SecondFactor,
})

function SecondFactor() {
  const router = useRouter()
  const access = Route.useLoaderData()
  const [code, setCode] = useState('')
  const action = useAction()
  const setup = access.state === 'setup' ? access : null

  const enter = async (e: FormEvent) => {
    e.preventDefault()
    if (await action.run(() => api('/admin/access', { body: { code } }))) await router.navigate({ to: '/admin' })
    else setCode('')
  }

  return (
    <main className="page">
      <div className="center">
        <form className="factor" onSubmit={enter}>
          <h1>{setup ? 'Set up your second factor' : 'Enter your code'}</h1>
          {setup ? (
            <>
              <p className="mut" style={{ lineHeight: 1.6 }}>
                The admin console needs a code from an authenticator app as well as your sign-in. Scan this with the app on your phone, or type the key in by hand.
              </p>
              <Code text={setup.uri} />
              <code data-testid="totp-secret">{setup.secret}</code>
            </>
          ) : (
            <p className="mut" style={{ lineHeight: 1.6 }}>
              Open your authenticator app and type the six digits it shows for BMS Lab.
            </p>
          )}
          <label className="lab">
            Code
            <input className="in" inputMode="numeric" autoComplete="one-time-code" autoFocus maxLength={6} pattern="\d{6}" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
          </label>
          <Problem>{action.error}</Problem>
          <button className="b bp b-lg" disabled={action.busy || code.length !== 6}>
            Open the admin console
          </button>
          <p className="sub">
            <Link to="/">Back to the studio</Link>
          </p>
        </form>
      </div>
    </main>
  )
}

/** The key as a QR code, drawn as one SVG path. Nothing is drawn when the text is too long for one. */
function Code({ text }: { text: string }) {
  const grid = qrCode(text)
  if (!grid) return null
  const path = grid.flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : ''))).join('')
  return (
    <div className="qr">
      <svg width={176} height={176} viewBox={`-2 -2 ${grid.length + 4} ${grid.length + 4}`} role="img" aria-label="QR code for your authenticator app">
        <path d={path} fill="#0A0F1A" />
      </svg>
    </div>
  )
}
