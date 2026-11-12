import { useState } from 'react'
import { api, type Notification } from '../../../lib/api'

/** What the person is told about, by email and by SMS. A tick is saved as it is made; `run` reports how that went. */
export function NotificationsSection({ loaded, run }: { loaded: Notification[]; run: (fn: () => Promise<unknown>) => Promise<boolean> }) {
  const [notifications, setNotifications] = useState(loaded)

  return (
    <section className="card" aria-labelledby="tell">
      <h2 className="h2" id="tell">
        Alert me when
      </h2>
      <table className="t plain" style={{ marginTop: 8 }}>
        <thead>
          <tr>
            <th scope="col" />
            <th scope="col" style={{ width: 70, textAlign: 'center' }}>
              Email
            </th>
            <th scope="col" style={{ width: 70, textAlign: 'center' }}>
              SMS
            </th>
          </tr>
        </thead>
        <tbody>
          {notifications.map((n) => (
            <tr key={n.event}>
              <td>{n.label}</td>
              {(['email', 'sms'] as const).map((channel) => (
                <td key={channel} style={{ textAlign: 'center' }}>
                  <input
                    className="ck"
                    type="checkbox"
                    aria-label={`${n.label} by ${channel === 'sms' ? 'SMS' : 'email'}`}
                    checked={n[channel]}
                    onChange={(e) => {
                      const next = { ...n, [channel]: e.target.checked }
                      setNotifications(notifications.map((x) => (x.event === n.event ? next : x)))
                      void run(() =>
                        api('/me/notifications', { method: 'PUT', body: { event: n.event, email: next.email, sms: next.sms } }),
                      )
                    }}
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
