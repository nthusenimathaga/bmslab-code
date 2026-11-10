import { roleNotes } from '@bms/shared/studio'
import { createFileRoute, useRouter } from '@tanstack/react-router'
import { useRef, useState, type FormEvent } from 'react'
import { api, type Role, type Team as TeamData } from '../lib/api'
import { OptionCards } from '../lib/brief-chat'
import { Icon, Problem, TopBar, ago, initials, useAction } from '../lib/ui'

export const Route = createFileRoute('/_app/team')({
  loader: () => api<TeamData>('/team'),
  component: Team,
})

const roleNames: Record<Role, string> = { owner: 'Owner', editor: 'Editor', viewer: 'Viewer' }
const roleOrder: Role[] = ['editor', 'viewer', 'owner']

function Team() {
  const router = useRouter()
  const { me } = Route.useRouteContext()
  const team = Route.useLoaderData()
  const [notice, setNotice] = useState<string | null>(null)
  const invite = useRef<HTMLDialogElement>(null)
  const action = useAction()

  /** Do something to the team, then show it as it now is. */
  const change = async (fn: () => Promise<unknown>, done?: string) => {
    setNotice(null)
    if (await action.run(fn)) {
      await router.invalidate()
      if (done) setNotice(done)
    }
  }

  return (
    <div className="page">
      <TopBar me={me} current="team" />
      <main className="main w-880">
        <div className="row between wrap">
          <div>
            <h1>Team</h1>
            <p className="mut" style={{ marginTop: 4 }}>
              People who can work on your apps in BMS Lab.
            </p>
          </div>
          {team.canManage && (
            <button className="b bp" onClick={() => invite.current?.showModal()}>
              <Icon name="plus" size={15} stroke={2} />
              Invite someone
            </button>
          )}
        </div>
        <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <Problem>{action.error}</Problem>
          {notice && <p className="note note-ok">{notice}</p>}
        </div>

        <div className="tw" style={{ marginTop: 18 }}>
          <table className="t" style={{ minWidth: 600 }}>
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Role</th>
                <th scope="col">Last active</th>
                <th scope="col">
                  <span className="sr">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {team.members.map((m) => (
                <tr key={m.userId}>
                  <td>
                    <span className="person">
                      <span className="avatar sm">{initials(m)}</span>
                      <span>
                        <b>{m.name ?? m.email.split('@')[0]}</b>
                        <span className="sub">{m.email}</span>
                      </span>
                    </span>
                  </td>
                  <td>
                    {team.canManage && !m.you ? (
                      <select
                        className="sel"
                        aria-label={`Role for ${m.name ?? m.email}`}
                        value={m.role}
                        disabled={action.busy}
                        onChange={(e) => change(() => api(`/team/members/${m.userId}`, { method: 'PATCH', body: { role: e.target.value } }))}
                      >
                        {roleOrder.map((r) => (
                          <option key={r} value={r}>
                            {roleNames[r]}
                          </option>
                        ))}
                      </select>
                    ) : (
                      roleNames[m.role]
                    )}
                  </td>
                  <td className="mut">{ago(m.lastActive)}</td>
                  <td style={{ textAlign: 'right' }}>
                    {m.you ? (
                      <span className="sub" style={{ padding: '0 14px', fontSize: 13 }}>
                        You
                      </span>
                    ) : (
                      team.canManage && (
                        <button
                          className="b bq b-sm danger"
                          disabled={action.busy}
                          onClick={() => change(() => api(`/team/members/${m.userId}`, { method: 'DELETE' }))}
                        >
                          Remove
                        </button>
                      )
                    )}
                  </td>
                </tr>
              ))}
              {team.invites.map((i) => (
                <tr key={i.email}>
                  <td>
                    <span className="person">
                      <span className="avatar sm">—</span>
                      <span>
                        <b>Invite sent</b>
                        <span className="sub">{i.email}</span>
                      </span>
                    </span>
                  </td>
                  <td>{roleNames[i.role]}</td>
                  <td className="mut">Pending</td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    {i.code && (
                      <>
                        <button
                          className="b bq b-sm"
                          style={{ color: 'var(--navy)' }}
                          disabled={action.busy}
                          onClick={() => change(() => api(`/team/invites/${i.code}/resend`, { method: 'POST' }), `Invite sent again to ${i.email}.`)}
                        >
                          Resend
                        </button>
                        <button className="b bq b-sm danger" disabled={action.busy} onClick={() => change(() => api(`/team/invites/${i.code}`, { method: 'DELETE' }))}>
                          Cancel
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

      </main>
      {team.canManage && (
        <InviteDialog
          dialog={invite}
          onSent={async (email) => {
            await router.invalidate()
            setNotice(`Invite sent to ${email}.`)
          }}
        />
      )}
    </div>
  )
}

/** The popup for inviting someone: their email, and what they will be allowed to do. */
function InviteDialog(props: { dialog: React.RefObject<HTMLDialogElement | null>; onSent: (email: string) => Promise<void> }) {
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
    <dialog className="pop" ref={props.dialog} aria-labelledby="invite-title" onClose={() => action.setError(null)}>
      <h2 id="invite-title">Invite someone to your team</h2>
      <p className="mut" style={{ marginTop: 4 }}>
        We’ll email them an invite code. They join when they sign in with it.
      </p>
      <form onSubmit={send}>
        <label className="lab">
          Email
          <input className="in" type="email" required autoFocus placeholder="name@business.co.za" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <div className="lab">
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
