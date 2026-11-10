import { AppShell, EmptyState, PageHeader } from '@app/ui'
import manifest from '../../../../manifest.json'

export default function Home() {
  return (
    <AppShell brand={manifest.name} nav={[{ label: 'Home', href: '/', icon: 'calendar', current: true }]}>
      <PageHeader title="Home" />
      <EmptyState title="Nothing here yet" description="This app has just been created. Its first pages are on the way." />
    </AppShell>
  )
}
