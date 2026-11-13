import { createFileRoute, redirect } from '@tanstack/react-router'
import { AuthShell } from '../features/auth/components/AuthShell'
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
    <AuthShell art={<SignInArt />}>
      <SignInForm invite={invite} />
    </AuthShell>
  )
}
