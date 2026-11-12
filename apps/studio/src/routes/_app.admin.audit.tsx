import type { AuditRow } from '@bms/shared/admin'
import { createFileRoute } from '@tanstack/react-router'
import { api } from '../lib/api'
import { when } from '../lib/format'

type Who = 'team' | 'client' | 'system'
type Search = { who?: Who; q?: string }
const filters: [Who | undefined, string][] = [
  [undefined, 'All'],
  ['team', 'Team'],
  ['client', 'Clients'],
  ['system', 'System'],
]
const query = (s: Search) => `who=${s.who ?? ''}&q=${encodeURIComponent(s.q ?? '')}`

export const Route = createFileRoute('/_app/admin/audit')({
  validateSearch: (search): Search => ({
    ...(filters.some(([id]) => id && id === search.who) && { who: search.who as Who }),
    ...(typeof search.q === 'string' && search.q && { q: search.q }),
  }),
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => api<AuditRow[]>(`/admin/audit?${query(deps)}`),
  component: Audit,
})

function Audit() {
  const rows = Route.useLoaderData()
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  return (
    <>
      <div className="head">
        <div>
          <h1>Security Log (Audit)</h1>
          <p className="mut small" style={{ marginTop: 4 }}>
            Permanent record of all actions. Can’t be edited or deleted.
          </p>
        </div>
        <a className="b" href={`/api/admin/audit.csv?${query(search)}`} download>
          Export CSV
        </a>
      </div>

      <div className="row wrap" style={{ margin: '20px 0 14px', gap: 12 }}>
        <div className="seg" role="tablist" aria-label="Who">
          {filters.map(([id, label]) => (
            <button key={label} role="tab" aria-selected={search.who === id} onClick={() => void navigate({ search: (now) => ({ ...now, who: id }), replace: true })}>
              {label}
            </button>
          ))}
        </div>
        <label style={{ flex: '0 1 280px' }}>
          <span className="sr">Search the log</span>
          <input className="in" type="search" placeholder="Search person, app or action" defaultValue={search.q ?? ''} onChange={(e) => void navigate({ search: (now) => ({ ...now, q: e.target.value || undefined }), replace: true })} />
        </label>
      </div>

      <div className="tw">
        <table className="t" data-testid="audit">
          <thead>
            <tr>
              <th scope="col">When</th>
              <th scope="col">Who</th>
              <th scope="col">Action</th>
              <th scope="col">Where</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="mono mut" style={{ whiteSpace: 'nowrap' }}>
                  {when(r.at)}
                </td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  {r.who}
                  <small>{r.role}</small>
                </td>
                <td>{r.action}</td>
                <td className="mono mut">{r.origin}</td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={4} className="mut">
                  Nothing matches.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {rows.length === 200 && <p className="sub" style={{ marginTop: 10 }}>The newest 200 are shown. Search, or export the CSV, for older ones.</p>}
    </>
  )
}
