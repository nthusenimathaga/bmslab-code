import { appStatusLabel } from '@bms/shared/workspace'
import { useState } from 'react'
import { Icon } from '../../../components/Icon'
import { Problem } from '../../../components/Problem'
import { api, type AppSummary, type Me } from '../../../lib/api'
import { useAction } from '../../../lib/hooks'

/** What a phone shows instead of the studio: a link to open on a computer, and how the apps are doing. */
export function PhoneNotice({ me }: { me: Me }) {
  const [apps, setApps] = useState<AppSummary[] | null>(null)
  const [sent, setSent] = useState(false)
  const action = useAction()

  return (
    <div className="phone-notice">
      <img className="logo" src="/logo.png" alt="BMS Lab" />
      <div className="body">
        <span className="glyph">
          <Icon name="laptop" size={26} />
        </span>
        <h1>Building works best on a computer</h1>
        <p className="mut" style={{ marginTop: 10, lineHeight: 1.6 }}>
          Open {window.location.host} on a laptop or desktop to build and change your apps.
        </p>
        <div style={{ marginTop: 28, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <Problem>{action.error}</Problem>
          {sent ? (
            <p className="note note-ok">Sent to {me.user.email}.</p>
          ) : (
            <button className="b bp" disabled={action.busy} onClick={async () => (await action.run(() => api('/me/email-link', { method: 'POST' }))) && setSent(true)}>
              Email me the link
            </button>
          )}
          {apps === null && (
            <button className="b" disabled={action.busy} onClick={() => action.run(async () => setApps(await api<AppSummary[]>('/apps')))}>
              Check on my apps
            </button>
          )}
        </div>
        {apps !== null &&
          (apps.length ? (
            <ul>
              {apps.map((a) => (
                <li key={a.id}>
                  <span>{a.name}</span>
                  <span className="mut">{appStatusLabel[a.status]}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mut" style={{ marginTop: 16 }}>
              You have no apps yet.
            </p>
          ))}
      </div>
      <p className="foot">
        We are building iOS and Android mobile apps.
        <br />
        Coming soon...
      </p>
    </div>
  )
}
