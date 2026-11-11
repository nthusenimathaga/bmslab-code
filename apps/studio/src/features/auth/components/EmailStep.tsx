import type { FormEvent } from 'react'
import { Problem } from '../../../components/Problem'

/** The first step of signing in: the email address, and the invite code the first time. */
export function EmailStep(props: {
  email: string
  inviteCode: string
  busy: boolean
  error: string | null
  notice: string | null
  onEmail: (email: string) => void
  onInviteCode: (inviteCode: string) => void
  onSubmit: (e: FormEvent) => void
  onRequestAccess: () => void
}) {
  return (
    <form onSubmit={props.onSubmit}>
      <div style={{ marginBottom: 8 }}>
        <h1>Sign in</h1>
        <p className="mut" style={{ marginTop: 6 }}>
          BMS Lab is invite only.
        </p>
      </div>
      <label className="lab">
        Email
        <input className="in" type="email" autoComplete="email" required value={props.email} onChange={(e) => props.onEmail(e.target.value)} />
      </label>
      <label className="lab">
        Invite code
        <input
          className="in invite-in"
          type="text"
          autoComplete="off"
          placeholder="BMS-XXXX-XXXX"
          aria-describedby="invite-help"
          value={props.inviteCode}
          onChange={(e) => props.onInviteCode(e.target.value)}
        />
        <span id="invite-help" className="sub" style={{ fontWeight: 400 }}>
          Only needed the first time you sign in.
        </span>
      </label>
      <Problem>{props.error}</Problem>
      {props.notice && <p className="note note-ok">{props.notice}</p>}
      <button className="b bp b-lg" style={{ marginTop: 4 }} disabled={props.busy}>
        Continue
      </button>
      <p className="small" style={{ color: 'var(--subtle)' }}>
        No invite?{' '}
        <button type="button" className="link" style={{ fontWeight: 400, textDecoration: 'underline' }} onClick={props.onRequestAccess}>
          Request access
        </button>
      </p>
    </form>
  )
}
