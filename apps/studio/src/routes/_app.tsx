import { Outlet, createFileRoute, redirect } from '@tanstack/react-router'
import { PhoneNotice } from '../features/apps/components/PhoneNotice'
import { useIsPhone } from '../features/apps/useIsPhone'
import { loadMe } from '../lib/api'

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

function Signed() {
  const { me } = Route.useRouteContext()
  return useIsPhone() ? <PhoneNotice me={me} /> : <Outlet />
}
