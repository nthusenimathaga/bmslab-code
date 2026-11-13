import type { FormEvent } from 'react'
import { Problem } from '../../../components/Problem'

/**
 * The first step of logging in: the email address, and the invite code the first time.
 * Asking to join shows the email address alone, since that is all it needs.
 */
export function EmailStep(props: {
  joining: boolean
  /** Asked to join and now on the waiting list: only the good news shows. */
  joined: boolean
  email: string
  inviteCode: string
  busy: boolean
  error: string | null
  notice: string | null
  onEmail: (email: string) => void
  onInviteCode: (inviteCode: string) => void
  onSubmit: (e: FormEvent) => void
  onJoining: (joining: boolean) => void
}) {
  return (
    <form onSubmit={props.onSubmit}>
      <div style={{ marginBottom: 8 }}>
        <h1>{props.joining ? 'Ask to join' : 'Log in'}</h1>
        <p className="mut" style={{ marginTop: 6 }}>
          {props.joining ? 'Leave your email and we’ll let you know when a spot opens.' : 'BMS is invite only.'}
        </p>
      </div>
      {props.joined ? (
        <p className="note note-good" role="status">
          You’re on the waiting list! We’ll email {props.email.trim()} when a spot opens.
        </p>
      ) : (
        <>
          <label className="lab">
            Email
            <input className="in" type="email" autoComplete="email" required value={props.email} onChange={(e) => props.onEmail(e.target.value)} />
          </label>
          {!props.joining && (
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
                Only needed the first time.
              </span>
            </label>
          )}
          <Problem>{props.error}</Problem>
          {props.notice && <p className="note note-ok">{props.notice}</p>}
          <button className="b bp b-lg" style={{ marginTop: 4 }} disabled={props.busy}>
            {props.joining ? 'Join the waiting list' : 'Continue'}
          </button>
        </>
      )}
      <p className="small" style={{ color: 'var(--subtle)' }}>
        {props.joining ? 'Already invited? ' : 'No invite? '}
        <button type="button" className="link" style={{ fontWeight: 400, textDecoration: 'underline' }} onClick={() => props.onJoining(!props.joining)}>
          {props.joining ? 'Back to log in' : 'Ask to join'}
        </button>
      </p>
    </form>
  )
}
