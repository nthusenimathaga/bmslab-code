import type { Env, PaymentEntry, PaymentKeys, Payments as PaymentsData } from '@bms/shared/dashboard'
import { useState, type FormEvent } from 'react'
import { Icon } from '../../../components/Icon'
import { Problem } from '../../../components/Problem'
import { api } from '../../../lib/api'
import { rand, when } from '../../../lib/format'
import { useAction } from '../../../lib/hooks'
import type { SectionProps } from '../sections'
import { useLoad } from '../useLoad'
import { Dot, Empty, Head, Segments, Waiting } from './parts'

const status: Record<PaymentEntry['status'], { label: string; tone: 'green' | 'orange' | 'red' | 'grey' }> = {
  paid: { label: 'Paid', tone: 'green' },
  waiting: { label: 'Waiting', tone: 'orange' },
  cancelled: { label: 'Cancelled', tone: 'grey' },
  failed: { label: 'Failed', tone: 'red' },
}

/**
 * Where the app's money goes: the business's own PayFast account. Test and Online codes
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
      {data.used ? (
        <p className="lead">Money goes straight to your own PayFast account. BMS Lab never holds your funds.</p>
      ) : (
        <Empty icon="payments" title="No payments yet" text={data.built ? 'Ask the builder in chat to add payments.' : 'App not ready yet.'} />
      )}

      {data.used && (
        <>
          <section className="card">
            <div className="row wrap">
              <h2 className="h2">PayFast</h2>
              <span className="sub">
                <Dot tone={data.keys[env] ? 'green' : 'grey'} />
                {data.keys[env] ? 'Linked' : 'Not linked'}
              </span>
              <span style={{ marginLeft: 'auto' }}>
                <Segments
                  label="Codes saved"
                  value={set}
                  onPick={setSet}
                  options={[
                    { id: 'test', label: 'Test Codes' },
                    { id: 'live', label: 'Online Codes' },
                  ]}
                />
              </span>
            </div>
            <KeysForm key={`${set}-${data.keys[set]?.verifiedAt ?? 'none'}`} path={path} set={set} saved={data.keys[set]} canManage={data.canManage} onChange={reload} />
            <p
              className="sub"
              style={{
                margin: '14px 0 0',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <Icon name="lock" size={13} />
              AI never sees your codes; they are securely stored and hidden from access.
            </p>
          </section>

          <div
            className="row"
            style={{
              marginTop: 24,
              alignItems: 'baseline',
              justifyContent: 'space-between',
            }}
          >
            <h2 className="h2">Recent payments</h2>
            {env === 'test' && <span className="sub">No real money</span>}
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
                    <td
                      style={{
                        textAlign: 'right',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {rand(p.amountCents)}
                    </td>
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
  const [keys, setKeys] = useState({
    merchantId: saved?.merchantId ?? '',
    merchantKey: '',
    passphrase: '',
  })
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
        placeholder={secret ? '••••••••' : `${set === 'test' ? 'From PayFast test mode — no real money' : 'From your main PayFast dashboard'}`}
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
              Unlink
            </button>
            <button className="b" onClick={() => setEditing(true)}>
              Replace codes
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
        {field('merchantKey', 'Merchant Key', true)}
        {field('passphrase', 'Passphrase', true)}
      </div>
      <div className="row wrap" style={{ marginTop: 16 }}>
        {set === 'live' && (
          <span style={{ fontSize: 13 }}>
            <Dot tone="orange" />
            Needed before going online
          </span>
        )}
        {props.canManage && (
          <button className="b bp" style={{ marginLeft: 'auto' }} disabled={action.busy}>
            Save & verify
          </button>
        )}
      </div>
      <Problem>{action.error}</Problem>
    </form>
  )
}
