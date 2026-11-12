import { Problem } from '../../../components/Problem'
import { api, type Device } from '../../../lib/api'
import { ago } from '../../../lib/format'

/** The browsers the person is signed in on, and a way to sign out of all the others. */
export function DevicesSection({
  devices,
  busy,
  error,
  change,
}: {
  devices: Device[]
  busy: boolean
  error: string | null
  change: (fn: () => Promise<unknown>) => void
}) {
  return (
    <section className="card" aria-labelledby="devices">
      <div className="row wrap">
        <h2 className="h2" id="devices">
          Signed-in devices
        </h2>
        <button
          className="b bq b-sm danger"
          style={{ marginLeft: 'auto' }}
          disabled={busy || devices.length < 2}
          onClick={() => change(() => api('/me/sessions/sign-out-others', { method: 'POST' }))}
        >
          Sign out everywhere
        </button>
      </div>
      <ul className="devices">
        {devices.map((d, i) => (
          <li key={i}>
            <span className="grow" style={{ minWidth: 0 }}>
              <b>{d.browser}</b>
              {d.current && <span className="sub">This device</span>}
            </span>
            <span className="sub">{d.current ? 'Active now' : ago(d.lastSeenAt)}</span>
          </li>
        ))}
      </ul>
      <Problem>{error}</Problem>
    </section>
  )
}
