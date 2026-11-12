import type { Connections as ConnectionsData, KeySlot } from '@bms/shared/dashboard'
import { useState, type FormEvent } from 'react'
import { Icon } from '../../../components/Icon'
import { Problem } from '../../../components/Problem'
import { api } from '../../../lib/api'
import { ago } from '../../../lib/format'
import { useAction } from '../../../lib/hooks'
import { Popup } from '../../workspace/components/Popup'
import type { SectionProps } from '../sections'
import { useLoad } from '../useLoad'
import { Dot, Empty, Head, Waiting } from './parts'

const icons = {
  'Sign-in': 'users',
  SMS: 'message',
  Email: 'mail',
  Files: 'folder',
  Payments: 'payments',
} as const

/** What the app talks to, and the keys its builder asked the owner for. */
export function Connections({ appId, env, canEdit, go }: SectionProps) {
  const path = `/apps/${appId}/dashboard`
  const { data, refusal, reload } = useLoad<ConnectionsData>(`${path}/connections?env=${env}`)
  const [adding, setAdding] = useState<KeySlot | null>(null)
  const action = useAction()

  const remove = (slot: KeySlot) =>
    action.run(async () => {
      await api(`${path}/keys/${slot.name}?env=${env}`, { method: 'DELETE' })
      await reload()
    })

  return (
    <>
      <Head title="Linked Services" />
      <p className="lead">Outside services your app uses. AI never sees your secret codes; they are securely stored and hidden from access.</p>
      {!data ? (
        <Waiting refusal={refusal} />
      ) : !data.built ? (
        <Empty icon="plug" title="No linked services yet" text="App not ready yet." />
      ) : !data.builtIn.length && !data.keys.length ? (
        <Empty icon="plug" title="No linked services" text="Your app doesn’t use any outside services. If a feature ever needs one, it shows here." />
      ) : (
        <>
          {data.builtIn.length > 0 && (
            <>
              <h2 className="h2" style={{ marginTop: 22 }}>
                Included by BMS Lab
              </h2>
              <div className="tiles">
                {data.builtIn.map((c) => (
                  <button className="card" key={c.name} onClick={() => c.section && go(c.section)}>
                    <span className="ico-tile">
                      <Icon name={icons[c.name as keyof typeof icons] ?? 'plug'} />
                    </span>
                    <span>
                      <b>{c.name}</b>
                      <small>
                        <Dot tone={c.ok ? 'green' : 'orange'} />
                        {c.status}
                      </small>
                    </span>
                  </button>
                ))}
              </div>
            </>
          )}

          <h2 className="h2 gap">Your Service Codes</h2>
          <Problem>{action.error}</Problem>
          {data.keys.length ? (
            <>
              <div className="tw">
                <table className="t" data-testid="keys">
                  <thead>
                    <tr>
                      <th scope="col">Name</th>
                      <th scope="col">Value</th>
                      <th scope="col">Used by</th>
                      <th scope="col">Added</th>
                      <th scope="col">
                        <span className="sr">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.keys.map((k) =>
                      k.value ? (
                        <tr key={k.name}>
                          <td className="strong">{k.name}</td>
                          <td className="mono mut">{k.value}</td>
                          <td className="mut">{k.usedFor}</td>
                          <td className="mut">{ago(k.addedAt)}</td>
                          <td className="acts">
                            {canEdit && (
                              <>
                                <button className="b bq" onClick={() => setAdding(k)}>
                                  Replace
                                </button>
                                <button className="b bq bad" disabled={action.busy} onClick={() => remove(k)}>
                                  Remove
                                </button>
                              </>
                            )}
                          </td>
                        </tr>
                      ) : (
                        <tr key={k.name}>
                          <td className="strong">{k.name}</td>
                          <td colSpan={3}>
                            <span className="waiting">
                              <Dot tone="orange" />
                              Requested by the builder for {k.usedFor}
                            </span>
                          </td>
                          <td className="acts">
                            {canEdit && (
                              <button className="b bp" onClick={() => setAdding(k)}>
                                Add code
                              </button>
                            )}
                          </td>
                        </tr>
                      ),
                    )}
                  </tbody>
                </table>
              </div>
              <p className="sub foot">Test and Online keep separate codes. These are the {env === 'live' ? 'Online' : 'Test'} codes.</p>
            </>
          ) : (
            <p className="sub foot">No extra service codes needed. If a feature ever needs one, we’ll ask here.</p>
          )}
        </>
      )}

      {adding && (
        <KeyForm
          path={`${path}/keys/${adding.name}?env=${env}`}
          slot={adding}
          env={env}
          onClose={() => setAdding(null)}
          onSaved={async () => {
            setAdding(null)
            await reload()
          }}
        />
      )}
    </>
  )
}

function KeyForm(props: { path: string; slot: KeySlot; env: string; onClose: () => void; onSaved: () => Promise<void> }) {
  const [value, setValue] = useState('')
  const action = useAction()
  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (await action.run(() => api(props.path, { method: 'PUT', body: { value } }))) await props.onSaved()
  }
  return (
    <Popup title={`${props.slot.name} for ${props.env === 'live' ? 'Online' : 'Test'}`} slim onClose={props.onClose}>
      <p className="mut" style={{ marginTop: 4 }}>
        Used for {props.slot.usedFor}.{' '}
        {props.slot.kind === 'browser'
          ? 'Tip: Lock this code to your app’s web address inside the provider’s settings so nobody else can use it.'
          : 'Kept secret on our servers; never exposed inside the app.'}
      </p>
      <form onSubmit={save}>
        <label className="lab">
          Value
          <input className="in" type="password" required autoFocus autoComplete="off" value={value} onChange={(e) => setValue(e.target.value)} />
        </label>
        <Problem>{action.error}</Problem>
        <div className="row end">
          <button type="button" className="b" onClick={props.onClose}>
            Cancel
          </button>
          <button className="b bp" disabled={action.busy}>
            Save
          </button>
        </div>
      </form>
    </Popup>
  )
}
