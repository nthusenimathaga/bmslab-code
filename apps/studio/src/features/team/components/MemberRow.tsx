import { api, type Team } from '../../../lib/api'
import { ago, initials } from '../../../lib/format'
import { roleNames, roleOrder } from '../roles'

/** Someone on the team: who they are, their role, and when they were last here. A manager can change the role or remove them. */
export function MemberRow({
  m,
  canManage,
  busy,
  change,
}: {
  m: Team['members'][number]
  canManage: boolean
  busy: boolean
  change: (fn: () => Promise<unknown>) => void
}) {
  return (
    <tr>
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
        {canManage && !m.you ? (
          <select
            className="sel"
            aria-label={`Role for ${m.name ?? m.email}`}
            value={m.role}
            disabled={busy}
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
          canManage && (
            <button className="b bq b-sm danger" disabled={busy} onClick={() => change(() => api(`/team/members/${m.userId}`, { method: 'DELETE' }))}>
              Remove
            </button>
          )
        )}
      </td>
    </tr>
  )
}
