import { roleNotes } from '@bms/shared/studio'
import { useState, type FormEvent, type RefObject } from 'react'
import { OptionCards } from '../../../components/OptionCards'
import { Problem } from '../../../components/Problem'
import { api, type Role } from '../../../lib/api'
import { useAction } from '../../../lib/hooks'
import { roleNames, roleOrder } from '../roles'

/** The popup for inviting someone: their email, and what they will be allowed to do. */
export function InviteDialog(props: { dialog: RefObject<HTMLDialogElement | null>; onSent: (email: string) => Promise<void> }) {
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<Role>('editor')
  const action = useAction()

  const close = () => {
    props.dialog.current?.close()
    action.setError(null)
  }
  const send = async (e: FormEvent) => {
    e.preventDefault()
    const to = email.trim()
    if (!(await action.run(() => api('/team/invites', { body: { email: to, role } })))) return
    setEmail('')
    setRole('editor')
    close()
    await props.onSent(to)
  }

  return (
    <dialog className="pop invite" ref={props.dialog} aria-labelledby="invite-title" onClose={() => action.setError(null)}>
      <h2 id="invite-title">Invite team member</h2>
      <p className="mut" style={{ marginTop: 4 }}>
        We’ll email them an invite code. They join when they sign in with it.
      </p>
      <form onSubmit={send}>
        <label className="lab">
          Email
          <input className="in" type="email" required autoFocus placeholder="name@business.co.za" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <div className="lab side-cards">
          <span id="invite-role">What they can do</span>
          <OptionCards
            options={roleOrder.map((r) => ({ label: roleNames[r], description: roleNotes[r] }))}
            multi={false}
            picked={[roleNames[role]]}
            disabled={action.busy}
            onPick={([name]) => setRole(roleOrder.find((r) => roleNames[r] === name) ?? 'editor')}
          />
        </div>
        <Problem>{action.error}</Problem>
        <div className="row end">
          <button type="button" className="b" onClick={close}>
            Cancel
          </button>
          <button className="b bp" disabled={action.busy}>
            Send invite
          </button>
        </div>
      </form>
    </dialog>
  )
}
