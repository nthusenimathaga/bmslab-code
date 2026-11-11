import type { Team } from '../../../lib/api'
import { InviteRow } from './InviteRow'
import { MemberRow } from './MemberRow'

/** Everyone on the team, then the invites still out. `change` does something to the team and shows it as it now is. */
export function TeamTable({ team, busy, change }: { team: Team; busy: boolean; change: (fn: () => Promise<unknown>, done?: string) => void }) {
  return (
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
            <MemberRow key={m.userId} m={m} canManage={team.canManage} busy={busy} change={change} />
          ))}
          {team.invites.map((i) => (
            <InviteRow key={i.email} i={i} busy={busy} change={change} />
          ))}
        </tbody>
      </table>
    </div>
  )
}
