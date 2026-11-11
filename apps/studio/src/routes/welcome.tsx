import { createFileRoute, redirect, useRouter } from '@tanstack/react-router'
import { SetupArt } from '../features/onboarding/components/SetupArt'
import { SetupForm } from '../features/onboarding/components/SetupForm'
import { api, loadMe } from '../lib/api'

// First sign-in setup: the owner describes the business, and everyone agrees to the terms.
export const Route = createFileRoute('/welcome')({
  ssr: false,
  beforeLoad: async () => {
    const me = await loadMe()
    if (!me) throw redirect({ to: '/signin' })
    if (!me.needs.business && !me.needs.terms) throw redirect({ to: '/' })
    return { me }
  },
  component: Welcome,
})

function Welcome() {
  const router = useRouter()
  const { me } = Route.useRouteContext()

  const signOut = async () => {
    await api('/auth/signout', { method: 'POST' })
    await router.navigate({ to: '/signin' })
  }

  return (
    <div className="split">
      <section className="split-form">
        <img src="/logo.png" alt="BMS Lab" style={{ height: 26, width: 'auto', alignSelf: 'flex-start' }} />
        <div className="middle" style={{ padding: '40px 0' }}>
          <SetupForm me={me} />
        </div>
        <p className="sub">
          Signed in as {me.user.email} ·{' '}
          <button type="button" className="link" style={{ fontWeight: 400, textDecoration: 'underline' }} onClick={signOut}>
            Not you?
          </button>
        </p>
      </section>

      <SetupArt />
    </div>
  )
}
