import type { AppUser, AppUsers } from '@bms/shared/dashboard'
import { useEffect, useState, type FormEvent } from 'react'
import { Icon } from '../../../components/Icon'
import { Problem } from '../../../components/Problem'
import { api } from '../../../lib/api'
import { ago, heading } from '../../../lib/format'
import { useAction, useDismiss } from '../../../lib/hooks'
import type { SectionProps } from '../sections'
import { useLoad } from '../useLoad'
import { Dot, Head, Search, Segments, Waiting } from './parts'

/** The people who sign in to the app itself. In Test their role can be changed and they can be blocked. */
export function Users({ appId, env, canChange }: SectionProps) {
  const [role, setRole] = useState('')
  const [search, setSearch] = useState('')
  const path = `/apps/${appId}/dashboard/users`
  const { data, refusal, reload } = useLoad<AppUsers>(`${path}?env=${env}&role=${encodeURIComponent(role)}&q=${encodeURIComponent(search)}`)
  const action = useAction()
  const [inviting, setInviting] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)

  const change = (user: AppUser, body: { role?: string; blocked?: boolean }) =>
    action.run(async () => {
      await api(`${path}/${user.id}?env=${env}`, { method: 'PATCH', body })
      await reload()
    })

  return (
    <>
      <Head title="Users" env={env}>
        {canChange && data && (
          <button className="b bp" onClick={() => (setInviting(true), setNotice(null))}>
            <Icon name="plus" size={14} stroke={2} />
            Invite user
          </button>
        )}
      </Head>
      <p className="lead">Users who sign in to your app (not your BMS Lab team members).</p>
      {inviting && data && (
        <InviteUser
          path={`${path}?env=${env}`}
          roles={data.roles.map((r) => r.role)}
          onClose={() => setInviting(false)}
          onDone={async (message) => {
            setInviting(false)
            setNotice(message)
            await reload()
          }}
        />
      )}
      {notice && (
        <p className="note note-ok" role="status" style={{ marginTop: 12 }}>
          {notice}
        </p>
      )}
      {data ? (
        <>
          <div className="bar-row">
            <Segments
              label="Filter by role"
              value={role}
              onPick={setRole}
              options={[{ role: '', count: data.total }, ...data.roles].map((r) => ({
                id: r.role,
                label: (
                  <>
                    {r.role ? heading(r.role) : 'All'} <small>{r.count}</small>
                  </>
                ),
              }))}
            />
            <span className="right">
              <Search label="Search users" placeholder="Search name or number" value={search} onChange={setSearch} />
            </span>
          </div>
          <Problem>{action.error}</Problem>
          <div className="tw">
            <table className="t" data-testid="users">
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">Signs in with</th>
                  <th scope="col">Role</th>
                  <th scope="col">Last seen</th>
                  <th scope="col">Status</th>
                  {canChange && (
                    <th scope="col">
                      <span className="sr">Actions</span>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {data.users.map((u) => (
                  <tr key={u.id}>
                    <td className="strong">{u.name || 'No name yet'}</td>
                    <td className="mut">{u.contact}</td>
                    <td className="mut">{heading(u.role)}</td>
                    <td className="mut">{ago(u.lastSeen)}</td>
                    <td className="mut">
                      <Dot tone={u.blocked ? 'red' : 'green'} />
                      {u.blocked ? 'Blocked' : 'Active'}
                    </td>
                    {canChange && (
                      <td className="acts">
                        <UserMenu user={u} roles={data.roles.map((r) => r.role)} busy={action.busy} onChange={(body) => change(u, body)} />
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="sub foot">{data.users.length ? `Showing ${data.users.length} of ${data.total}` : 'Nobody has signed in yet.'}</p>
        </>
      ) : (
        <Waiting refusal={refusal} />
      )}
    </>
  )
}

/** Add someone before they have signed in, with the role they will have when they do. */
function InviteUser(props: { path: string; roles: string[]; onClose: () => void; onDone: (message: string) => Promise<void> }) {
  // The roles people already hold are offered, and any other can be typed: the app decides what a role may do.
  const [person, setPerson] = useState({ name: '', contact: '', role: 'staff' })
  const action = useAction()
  const send = async (e: FormEvent) => {
    e.preventDefault()
    await action.run(async () => {
      const result = await api<{ sent: boolean; reason: string | null }>(props.path, { body: person })
      await props.onDone(result.sent ? `${person.name} was added and sent the app link.` : `${person.name} was added. The invitation was not sent: ${result.reason}`)
    })
  }
  return (
    <form className="card" style={{ marginTop: 14 }} onSubmit={send} aria-label="Invite user">
      <div className="fields" style={{ marginTop: 0 }}>
        <label className="lab">
          Name
          <input className="in" required maxLength={120} value={person.name} onChange={(e) => setPerson({ ...person, name: e.target.value })} />
        </label>
        <label className="lab">
          Phone number or email
          <input className="in" required value={person.contact} onChange={(e) => setPerson({ ...person, contact: e.target.value })} />
        </label>
        <label className="lab">
          Role
          <input className="in" required maxLength={40} list="invite-roles" value={person.role} onChange={(e) => setPerson({ ...person, role: e.target.value.toLowerCase() })} />
          <datalist id="invite-roles">
            {props.roles.map((r) => (
              <option key={r} value={r} />
            ))}
          </datalist>
        </label>
      </div>
      <Problem>{action.error}</Problem>
      <div className="row end" style={{ marginTop: 14 }}>
        <button type="button" className="b" onClick={props.onClose}>
          Cancel
        </button>
        <button className="b bp" disabled={action.busy}>
          Send invite
        </button>
      </div>
    </form>
  )
}

function UserMenu(props: { user: AppUser; roles: string[]; busy: boolean; onChange: (body: { role?: string; blocked?: boolean }) => void }) {
  // The menu is placed against the window, so the table's scrolling edge cannot cut it off.
  const [open, setOpen] = useState<{ top: number; right: number } | null>(null)
  const ref = useDismiss(Boolean(open), () => setOpen(null))
  useEffect(() => {
    if (!open) return
    const close = () => setOpen(null)
    window.addEventListener('scroll', close, true)
    window.addEventListener('resize', close)
    return () => {
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('resize', close)
    }
  }, [open])
  const toggle = (button: HTMLButtonElement) => {
    if (open) return setOpen(null)
    const box = button.getBoundingClientRect()
    setOpen({ top: box.bottom + 4, right: window.innerWidth - box.right })
  }
  const choose = (body: { role?: string; blocked?: boolean }) => {
    setOpen(null)
    props.onChange(body)
  }
  return (
    <div ref={ref} style={{ position: 'relative', display: 'inline-block' }}>
      <button className="b bq ib" aria-haspopup="menu" aria-expanded={Boolean(open)} aria-label={`More actions for ${props.user.name || props.user.contact}`} disabled={props.busy} onClick={(e) => toggle(e.currentTarget)}>
        <Icon name="more" />
      </button>
      {open && (
        <div className="menu" role="menu" style={{ position: 'fixed', left: 'auto', top: open.top, right: open.right }}>
          {props.roles
            .filter((r) => r !== props.user.role)
            .map((r) => (
              <button key={r} role="menuitem" onClick={() => choose({ role: r })}>
                Make {heading(r).toLowerCase()}
              </button>
            ))}
          <button role="menuitem" className={props.user.blocked ? undefined : 'danger'} onClick={() => choose({ blocked: !props.user.blocked })}>
            {props.user.blocked ? 'Unblock' : 'Block'}
          </button>
        </div>
      )}
    </div>
  )
}
