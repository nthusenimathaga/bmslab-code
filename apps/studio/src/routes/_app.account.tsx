import { createFileRoute, useRouter } from '@tanstack/react-router'
import { useState, type FormEvent } from 'react'
import { api, type Device, type Notification } from '../lib/api'
import { PhoneField, fromE164, toE164 } from '../lib/phone'
import { Problem, TopBar, ago, useAction } from '../lib/ui'

export const Route = createFileRoute('/_app/account')({
  loader: async () => {
    const [notifications, devices] = await Promise.all([api<Notification[]>('/me/notifications'), api<Device[]>('/me/sessions')])
    return { notifications, devices }
  },
  component: Account,
})

function Account() {
  const router = useRouter()
  const { me } = Route.useRouteContext()
  const loaded = Route.useLoaderData()
  const { devices } = loaded
  const [notifications, setNotifications] = useState(loaded.notifications)
  const [name, setName] = useState(me.user.name ?? '')
  const [phone, setPhone] = useState(() => fromE164(me.user.phone))
  const [saved, setSaved] = useState(false)
  const profile = useAction()
  const other = useAction()

  const save = async (e: FormEvent) => {
    e.preventDefault()
    setSaved(false)
    const number = phone.national.trim() ? toE164(phone.national, phone.iso) : null
    if (phone.national.trim() && !number) return profile.setError('That mobile number does not look right for the country you chose.')
    if (await profile.run(() => api('/me', { method: 'PATCH', body: { name, phone: number } }))) {
      setSaved(true)
      await router.invalidate()
    }
  }

  const change = async (fn: () => Promise<unknown>) => {
    if (await other.run(fn)) await router.invalidate()
  }

  const signOut = async () => {
    await api('/auth/signout', { method: 'POST' })
    await router.navigate({ to: '/signin' })
  }

  return (
    <div className="page">
      <TopBar me={me} current="account" />
      <main className="main w-720" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <h1 style={{ marginBottom: 4 }}>Account</h1>

        <section className="card" aria-labelledby="profile">
          <h2 className="h2" id="profile">
            Profile
          </h2>
          <form onSubmit={save}>
            <div className="fields">
              <label className="lab">
                Name
                <input className="in in-sm" required maxLength={80} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
              </label>
              <div className="lab">
                <label htmlFor="mobile">Mobile</label>
                <PhoneField id="mobile" iso={phone.iso} national={phone.national} onChange={setPhone} />
              </div>
              <label className="lab full">
                Email
                <input className="in in-sm" value={me.user.email} readOnly aria-describedby="email-help" style={{ background: 'var(--surface-2)' }} />
                <span id="email-help" className="sub" style={{ fontWeight: 400 }}>
                  This is the address you sign in with.
                </span>
              </label>
            </div>
            <div style={{ marginTop: 12 }}>
              <Problem>{profile.error}</Problem>
            </div>
            <div className="row end" style={{ marginTop: 14 }}>
              {saved && <span className="sub">Saved</span>}
              <button className="b bp" disabled={profile.busy}>
                Save
              </button>
            </div>
          </form>
        </section>

        <section className="card" aria-labelledby="tell">
          <h2 className="h2" id="tell">
            Tell me when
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
                          void other.run(() =>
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

        <section className="card" aria-labelledby="devices">
          <div className="row wrap">
            <h2 className="h2" id="devices">
              Signed in on
            </h2>
            <button
              className="b bq b-sm danger"
              style={{ marginLeft: 'auto' }}
              disabled={other.busy || devices.length < 2}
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
                <span className="sub">{d.current ? 'Now' : ago(d.lastSeenAt)}</span>
              </li>
            ))}
          </ul>
          <Problem>{other.error}</Problem>
        </section>

        <div>
          <button className="b" onClick={signOut}>
            Sign out
          </button>
        </div>
      </main>
    </div>
  )
}
