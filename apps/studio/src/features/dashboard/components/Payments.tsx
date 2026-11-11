import type { Payments as PaymentsData } from '@bms/shared/dashboard'
import type { SectionProps } from '../sections'
import { useLoad } from '../useLoad'
import { Dot, Head, Waiting } from './parts'

/** Where the app's money goes. Each provider is the owner's own account. */
export function Payments({ appId }: SectionProps) {
  const { data, refusal } = useLoad<PaymentsData>(`/apps/${appId}/dashboard/payments`)
  return (
    <>
      <Head title="Payments" />
      <p className="lead">Money goes straight to your own account. BMS Lab never holds your funds.</p>
      {data ? (
        <>
          <div className="tiles">
            {data.providers.map((p) => (
              <div className="card" key={p.name}>
                <span>
                  <b style={{ fontWeight: 600 }}>{p.name}</b>
                  <small>
                    <Dot tone={p.connected ? 'green' : 'grey'} />
                    {p.connected ? 'Connected' : 'Not connected'}
                  </small>
                </span>
              </div>
            ))}
          </div>
          <p className="sub foot">{data.used ? 'No provider is connected, so the app cannot take payments yet.' : 'This app does not take payments. Ask the builder in the chat if it should.'}</p>
        </>
      ) : (
        <Waiting refusal={refusal} />
      )}
    </>
  )
}
