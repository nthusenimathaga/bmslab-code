import { createFileRoute, useRouter } from '@tanstack/react-router'
import { TopBar } from '../components/TopBar'
import { DevicesSection } from '../features/account/components/DevicesSection'
import { NotificationsSection } from '../features/account/components/NotificationsSection'
import { ProfileSection } from '../features/account/components/ProfileSection'
import { api, type Device, type Notification } from '../lib/api'
import { useAction } from '../lib/hooks'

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
  const { notifications, devices } = Route.useLoaderData()
  const other = useAction()

  const change = async (fn: () => Promise<unknown>) => {
    if (await other.run(fn)) await router.invalidate()
  }

  return (
    <div className="page">
      <TopBar me={me} current="account" />
      <div className="scroll">
        <main className="main w-720" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <h1 style={{ marginBottom: 4 }}>My account</h1>

          <ProfileSection user={me.user} />

          <NotificationsSection loaded={notifications} run={other.run} />

          <DevicesSection devices={devices} busy={other.busy} error={other.error} change={change} />
        </main>
      </div>
    </div>
  )
}
