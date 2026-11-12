import type { InviteRow, Invites as InvitesData } from '@bms/shared/admin'
import { createFileRoute, useRouter } from '@tanstack/react-router'
import { useState, type FormEvent } from 'react'
import { Problem } from '../components/Problem'
import { api } from '../lib/api'
import { credits } from '../lib/format'
import { useAction } from '../lib/hooks'

export const Route = createFileRoute('/_app/admin/invites')({
  loader: () => api<InvitesData>('/admin/invites'),
  component: Invites,
})

const state: Record<InviteRow['status'], [string, string]> = {
  used: ['Used', 'dot green'],
  waiting: ['Waiting', 'dot orange'],
  expired: ['Expired', 'dot'],
  revoked: ['Cancelled', 'dot red'],
}

function Invites() {
  const router = useRouter()
  const { invites, waitlist } = Route.useLoaderData()
  const [email, setEmail] = useState('')
  const [business, setBusiness] = useState('')
  const [starting, setStarting] = useState('2,000')
  const [days, setDays] = useState<14 | 30>(14)
  const [made, setMade] = useState<InviteRow | null>(null)
  const [copied, setCopied] = useState(false)
  const action = useAction()

  const create = (e: FormEvent) => {
    e.preventDefault()
    setMade(null)
    setCopied(false)
    const n = Number(starting.replace(/[\s,]/g, ''))
    if (!Number.isInteger(n) || n < 0) return action.setError('Starting credits is a whole number, such as 2,000.')
    void action.run(async () => {
      setMade(await api<InviteRow>('/admin/invites', { body: { email: email.trim() || undefined, business: business.trim() || undefined, credits: n, days } }))
      setEmail('')
      setBusiness('')
      await router.invalidate()
    })
  }
  const revoke = (code: string) =>
    action.run(async () => {
      await api(`/admin/invites/${code}/revoke`, { method: 'POST' })
      await router.invalidate()
    })

  return (
    <>
      <h1>Invites</h1>
      <p className="mut small" style={{ marginTop: 4 }}>
        Every workspace starts with an invite.
      </p>

      <section className="panel">
        <h2 className="h2">New invite</h2>
        <form className="inline" style={{ marginTop: 14 }} onSubmit={create}>
          <label className="lab" style={{ flex: '2 1 220px' }}>
            Owner’s email
            <input className="in" type="email" placeholder="Leave empty for an anyone-can-use invite" value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label className="lab" style={{ flex: '2 1 200px' }}>
            Business name
            <input className="in" maxLength={120} value={business} onChange={(e) => setBusiness(e.target.value)} />
          </label>
          <label className="lab" style={{ flex: '1 1 110px' }}>
            Starting credits
            <input className="in" inputMode="numeric" value={starting} onChange={(e) => setStarting(e.target.value)} />
          </label>
          <label className="lab" style={{ flex: '1 1 110px' }}>
            Expires after
            <select className="in" value={days} onChange={(e) => setDays(Number(e.target.value) as 14 | 30)}>
              <option value={14}>14 days</option>
              <option value={30}>30 days</option>
            </select>
          </label>
          <button className="b bp" disabled={action.busy}>
            Create invite
          </button>
        </form>
        <Problem>{action.error}</Problem>
        {made && (
          <div className="made" role="status">
            <span>{made.email ? `Invite emailed to ${made.email}` : 'Anyone-can-use invite created: whoever holds the code can use it, once'}</span>
            <span className="mono" data-testid="invite-code">
              {made.code}
            </span>
            <button
              className="b bq"
              onClick={() => {
                void navigator.clipboard.writeText(made.code)
                setCopied(true)
              }}
            >
              {copied ? 'Copied' : 'Copy code'}
            </button>
          </div>
        )}
      </section>

      <div className="tw" style={{ marginTop: 24 }}>
        <table className="t">
          <thead>
            <tr>
              <th scope="col">Code</th>
              <th scope="col">For</th>
              <th scope="col">Credits</th>
              <th scope="col">Status</th>
              <th scope="col">Created</th>
              <th scope="col">
                <span className="sr">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {invites.map((i) => (
              <tr key={i.code}>
                <td className="mono">{i.code}</td>
                <td>
                  {i.business ?? (i.email ? '—' : 'Anyone-can-use invite')}
                  <small>{i.email ?? 'Anyone holding the code'}</small>
                </td>
                <td className="num">{credits(i.credits)}</td>
                <td className="mut" style={{ whiteSpace: 'nowrap' }}>
                  <span className={state[i.status][1]} />
                  {state[i.status][0]}
                </td>
                <td className="mut">{new Date(i.createdAt).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' })}</td>
                <td className="r">
                  {i.status === 'waiting' && (
                    <button className="link danger small" disabled={action.busy} onClick={() => revoke(i.code)}>
                      Cancel invite

                    </button>
                  )}
                </td>
              </tr>
            ))}
            {!invites.length && (
              <tr>
                <td colSpan={6} className="mut">
                  No invites yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {waitlist.length > 0 && (
        <section style={{ marginTop: 32 }}>
          <h2 className="h2">Asked to join</h2>
          <div className="tw" style={{ marginTop: 10 }}>
            <table className="t">
              <tbody>
                {waitlist.map((w) => (
                  <tr key={w.email}>
                    <td>
                      {w.email}
                      {w.prompt && <p className="mut small">{w.prompt}</p>}
                    </td>
                    <td className="mut">{new Date(w.at).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' })}</td>
                    <td className="r">
                      <button className="link small" onClick={() => setEmail(w.email)}>
                        Invite
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  )
}
