import { api, type Team } from '../../../lib/api'
import { roleNames } from '../roles'

/** An invite that has not been taken up yet. While its code is known it can be sent again or cancelled. */
export function InviteRow({
  i,
  busy,
  change,
}: {
  i: Team['invites'][number]
  busy: boolean
  change: (fn: () => Promise<unknown>, done?: string) => void
}) {
  return (
    <tr>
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
              disabled={busy}
              onClick={() => change(() => api(`/team/invites/${i.code}/resend`, { method: 'POST' }), `Invite sent again to ${i.email}.`)}
            >
              Resend
            </button>
            <button className="b bq b-sm danger" disabled={busy} onClick={() => change(() => api(`/team/invites/${i.code}`, { method: 'DELETE' }))}>
              Cancel
            </button>
          </>
        )}
      </td>
    </tr>
  )
}
