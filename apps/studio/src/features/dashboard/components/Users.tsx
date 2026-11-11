import type { AppUser, AppUsers } from '@bms/shared/dashboard'
import { useState } from 'react'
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

  const change = (user: AppUser, body: { role?: string; blocked?: boolean }) =>
    action.run(async () => {
      await api(`${path}/${user.id}?env=${env}`, { method: 'PATCH', body })
      await reload()
    })

  return (
    <>
      <Head title="Users" env={env} />
      <p className="lead">People who sign in to your app. Not your BMS Lab team.</p>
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

function UserMenu(props: { user: AppUser; roles: string[]; busy: boolean; onChange: (body: { role?: string; blocked?: boolean }) => void }) {
  const [open, setOpen] = useState(false)
  const ref = useDismiss(open, () => setOpen(false))
  const choose = (body: { role?: string; blocked?: boolean }) => {
    setOpen(false)
    props.onChange(body)
  }
  return (
    <div ref={ref} style={{ position: 'relative', display: 'inline-block' }}>
      <button className="b bq ib" aria-haspopup="menu" aria-expanded={open} aria-label={`More actions for ${props.user.name || props.user.contact}`} disabled={props.busy} onClick={() => setOpen(!open)}>
        <Icon name="more" />
      </button>
      {open && (
        <div className="menu" role="menu" style={{ left: 'auto', right: 0, top: 32 }}>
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
