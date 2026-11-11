import type { Env, PaymentEntry, PaymentKeys, Payments as PaymentsData } from '@bms/shared/dashboard'
import { useState, type FormEvent } from 'react'
import { Icon } from '../../../components/Icon'
import { Problem } from '../../../components/Problem'
import { api } from '../../../lib/api'
import { rand, when } from '../../../lib/format'
import { useAction } from '../../../lib/hooks'
import type { SectionProps } from '../sections'
import { useLoad } from '../useLoad'
import { Dot, Head, Segments, Waiting } from './parts'

const status: Record<PaymentEntry['status'], { label: string; tone: 'green' | 'orange' | 'red' | 'grey' }> = {
  paid: { label: 'Paid', tone: 'green' },
  waiting: { label: 'Waiting', tone: 'orange' },
  cancelled: { label: 'Cancelled', tone: 'grey' },
  failed: { label: 'Failed', tone: 'red' },
}

/**
 * Where the app's money goes: the business's own PayFast account. Test keys and Live keys
 * are kept apart, and both can be saved from here whichever side is being looked at.
 */
export function Payments({ appId, env }: SectionProps) {
  const path = `/apps/${appId}/dashboard/payments`
  const { data, refusal, reload } = useLoad<PaymentsData>(`${path}?env=${env}`)
  const [set, setSet] = useState<Env>(env)

  if (!data) {
    return (
      <>
        <Head title="Payments" env={env} />
        <Waiting refusal={refusal} />
      </>
    )
  }
  return (
    <>
      <Head title="Payments" env={env} />
      <p className="lead">Money goes straight to your own account. BMS Lab never holds your funds.</p>
      <div className="tiles">
        {data.providers.map((p) => (
          <div className="card" key={p.name}>
            <span>
              <b style={{ fontWeight: 600 }}>{p.name}</b>
              <small>
                <Dot tone={p.connected ? 'green' : 'grey'} />
                {p.connected ? 'Connected' : p.available ? 'Not connected' : 'Coming later'}
              </small>
            </span>
          </div>
        ))}
      </div>

      {!data.used && <p className="sub foot">This app does not take payments. Ask the builder in the chat if it should.</p>}

      {data.used && (
        <>
          <section className="card">
            <div className="row wrap">
              <h2 className="h2">PayFast keys</h2>
              <span style={{ marginLeft: 'auto' }}>
                <Segments
                  label="Key set"
                  value={set}
                  onPick={setSet}
                  options={[
                    { id: 'test', label: 'Test keys' },
                    { id: 'live', label: 'Live keys' },
                  ]}
                />
              </span>
            </div>
            <KeysForm key={`${set}-${data.keys[set]?.verifiedAt ?? 'none'}`} path={path} set={set} saved={data.keys[set]} canManage={data.canManage} onChange={reload} />
            <p className="sub" style={{ margin: '14px 0 0', display: 'flex', alignItems: 'center', gap: 6 }}>
              <Icon name="lock" size={13} />
              Keys are encrypted and never shown to the builder.
            </p>
          </section>

          <div className="row" style={{ marginTop: 24, alignItems: 'baseline', justifyContent: 'space-between' }}>
            <h2 className="h2">Recent payments</h2>
            {env === 'test' && <span className="sub">Test payments · no real money</span>}
          </div>
          <div className="tw" style={{ marginTop: 10 }}>
            <table className="t" data-testid="payments">
              <thead>
                <tr>
                  <th scope="col">For</th>
                  <th scope="col">Client</th>
                  <th scope="col" style={{ textAlign: 'right' }}>
                    Amount
                  </th>
                  <th scope="col">Status</th>
                  <th scope="col">Date</th>
                </tr>
              </thead>
              <tbody>
                {data.recent.map((p) => (
                  <tr key={p.id}>
                    <td>{p.description}</td>
                    <td className="strong">{p.payer ?? '—'}</td>
                    <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{rand(p.amountCents)}</td>
                    <td className="mut nowrap">
                      <Dot tone={status[p.status].tone} />
                      {status[p.status].label}
                    </td>
                    <td className="mut nowrap">{when(p.at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!data.recent.length && <p className="sub foot">No payments yet.</p>}
        </>
      )}
    </>
  )
}

/** One set of keys: shown as saved, or as boxes to fill in. Saving checks them with PayFast first. */
function KeysForm(props: { path: string; set: Env; saved: PaymentKeys; canManage: boolean; onChange: () => Promise<unknown> }) {
  const { set, saved } = props
  const [editing, setEditing] = useState(!saved)
  const [keys, setKeys] = useState({ merchantId: saved?.merchantId ?? '', merchantKey: '', passphrase: '' })
  const action = useAction()
  const url = `${props.path}/keys?env=${set}`

  const save = async (e: FormEvent) => {
    e.preventDefault()
    await action.run(async () => {
      await api(url, { method: 'PUT', body: keys })
      await props.onChange()
    })
  }
  const disconnect = () =>
    action.run(async () => {
      await api(url, { method: 'DELETE' })
      await props.onChange()
    })
  const field = (name: keyof typeof keys, label: string, secret: boolean) => (
    <label className="lab">
      {label}
      <input
        className="in"
        type={secret ? 'password' : 'text'}
        autoComplete="off"
        required
        placeholder={secret ? '••••••••' : `From your PayFast ${set === 'test' ? 'sandbox' : 'dashboard'}`}
        value={keys[name]}
        onChange={(e) => setKeys({ ...keys, [name]: e.target.value })}
      />
    </label>
  )

  if (saved && !editing) {
    return (
      <div className="row wrap" style={{ marginTop: 16 }}>
        <span style={{ fontSize: 13 }}>
          <Dot tone="green" />
          Merchant {saved.merchantId} · verified with PayFast · {when(saved.verifiedAt)}
        </span>
        {props.canManage && (
          <>
            <button className="b bq danger" style={{ marginLeft: 'auto' }} disabled={action.busy} onClick={disconnect}>
              Disconnect
            </button>
            <button className="b" onClick={() => setEditing(true)}>
              Replace keys
            </button>
          </>
        )}
        <Problem>{action.error}</Problem>
      </div>
    )
  }
  return (
    <form onSubmit={save}>
      <div className="fields" style={{ marginTop: 16 }}>
        {field('merchantId', 'Merchant ID', false)}
        {field('merchantKey', 'Merchant key', true)}
        {field('passphrase', 'Passphrase', true)}
      </div>
      <div className="row wrap" style={{ marginTop: 16 }}>
        <span style={{ fontSize: 13 }}>
          <Dot tone="orange" />
          {set === 'live' ? 'Needed before you publish' : 'Use your PayFast sandbox keys here, so testing moves no real money'}
        </span>
        {props.canManage && (
          <button className="b bp" style={{ marginLeft: 'auto' }} disabled={action.busy}>
            Save and verify
          </button>
        )}
      </div>
      <Problem>{action.error}</Problem>
    </form>
  )
}
