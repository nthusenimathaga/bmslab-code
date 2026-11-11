import { createFileRoute, redirect } from '@tanstack/react-router'
import { SignInArt } from '../features/auth/components/SignInArt'
import { SignInForm } from '../features/auth/components/SignInForm'
import { loadMe } from '../lib/api'

export const Route = createFileRoute('/signin')({
  ssr: false,
  validateSearch: (search): { invite?: string } => (typeof search.invite === 'string' ? { invite: search.invite } : {}),
  beforeLoad: async () => {
    if (await loadMe()) throw redirect({ to: '/' })
  },
  component: SignIn,
})

function SignIn() {
  const { invite } = Route.useSearch()
  return (
    <div className="split">
      <section className="split-form">
        <img src="/logo.png" alt="BMS Lab" style={{ height: 26, width: 'auto', alignSelf: 'flex-start' }} />
        <div className="middle">
          <SignInForm invite={invite} />
        </div>
        <p className="sub">© 2026 BMS Lab</p>
      </section>

      <SignInArt />
    </div>
  )
}
