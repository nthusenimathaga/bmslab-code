import type { Domain as DomainData } from '@bms/shared/dashboard'
import type { SectionProps } from '../sections'
import { useLoad } from '../useLoad'
import { Dot, Head, Waiting } from './parts'

/** The addresses the app is served at. */
export function Domain({ appId }: SectionProps) {
  const { data, refusal } = useLoad<DomainData>(`/apps/${appId}/dashboard/domain`)
  return (
    <>
      <Head title="Domain" />
      <p className="lead">Where customers find your live app. Secure (https) certificates are set up for you.</p>
      {data ? (
        data.addresses.length ? (
          <div className="tw" style={{ marginTop: 18 }}>
            <table className="t" data-testid="addresses">
              <thead>
                <tr>
                  <th scope="col">Address</th>
                  <th scope="col">Status</th>
                  <th scope="col">
                    <span className="sr">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.addresses.map((a) => (
                  <tr key={a.host}>
                    <td className="strong">
                      {a.host} {a.kind === 'live' && <span className="tag">Primary</span>}
                    </td>
                    <td className="mut">
                      <Dot tone={a.ok ? 'green' : 'grey'} />
                      {a.status}
                    </td>
                    <td className="acts">
                      {a.ok && a.kind === 'live' && (
                        <a className="b bq" href={a.url} target="_blank" rel="noreferrer">
                          Open
                        </a>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="quiet">Your app gets its address when its plan is approved.</p>
        )
      ) : (
        <Waiting refusal={refusal} />
      )}
    </>
  )
}
