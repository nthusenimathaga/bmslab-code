import { PHONE_WIDTH } from '@bms/shared/studio'
import { Outlet, createFileRoute, redirect } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { api, loadMe, type AppSummary, type Me } from '../lib/api'
import { Icon, Problem, stageLabel, useAction } from '../lib/ui'

// Everything behind sign-in. Building needs a computer, so a phone gets a notice instead.
export const Route = createFileRoute('/_app')({
  ssr: false,
  beforeLoad: async () => {
    const me = await loadMe()
    if (!me) throw redirect({ to: '/signin' })
    if (me.needs.business || me.needs.terms) throw redirect({ to: '/welcome' })
    return { me }
  },
  component: Signed,
})

function useIsPhone() {
  const query = `(max-width: ${PHONE_WIDTH - 1}px)`
  const [phone, setPhone] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const media = window.matchMedia(query)
    const onChange = () => setPhone(media.matches)
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [query])
  return phone
}

function Signed() {
  const { me } = Route.useRouteContext()
  return useIsPhone() ? <PhoneNotice me={me} /> : <Outlet />
}

function PhoneNotice({ me }: { me: Me }) {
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
                  <span className="mut">{stageLabel[a.stage]}</span>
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
