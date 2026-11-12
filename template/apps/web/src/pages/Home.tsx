import { AppShell, EmptyState, PageHeader } from '@app/ui'
import manifest from '../../../../manifest.json'

export default function Home() {
  return (
    <AppShell brand={manifest.name} nav={[{ label: 'Home', href: '/', icon: 'calendar', current: true }]}>
      <PageHeader title="Home" />
      <EmptyState title="Coming Soon!" description="This app is being built right now." />
    </AppShell>
  )
}
