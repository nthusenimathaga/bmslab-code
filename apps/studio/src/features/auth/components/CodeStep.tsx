import type { FormEvent } from 'react'
import { Problem } from '../../../components/Problem'

/** The second step of signing in: the 6-digit code that was emailed. */
export function CodeStep(props: {
  sentTo: string
  code: string
  busy: boolean
  error: string | null
  notice: string | null
  onCode: (code: string) => void
  onSubmit: (e: FormEvent) => void
  onOtherEmail: () => void
  onNewCode: () => void
}) {
  return (
    <form onSubmit={props.onSubmit}>
      <div style={{ marginBottom: 8 }}>
        <h1>Check your email</h1>
        <p className="mut" style={{ marginTop: 6 }}>
          We sent a 6-digit code to {props.sentTo}. It works for 10 minutes.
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
          value={props.code}
          onChange={(e) => props.onCode(e.target.value.replace(/\D/g, ''))}
        />
      </label>
      <Problem>{props.error}</Problem>
      {props.notice && <p className="note note-ok">{props.notice}</p>}
      <button className="b bp b-lg" style={{ marginTop: 4 }} disabled={props.busy || props.code.length !== 6}>
        Sign in
      </button>
      <p className="small row between" style={{ color: 'var(--subtle)' }}>
        <button type="button" className="link" style={{ fontWeight: 400 }} onClick={props.onOtherEmail}>
          Use a different email
        </button>
        <button type="button" className="link" style={{ fontWeight: 400 }} onClick={props.onNewCode}>
          Send a new code
        </button>
      </p>
    </form>
  )
}
