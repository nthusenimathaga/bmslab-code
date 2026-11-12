import {
  Alert,
  AppShell,
  Badge,
  Button,
  Card,
  Field,
  Input,
  ItemList,
  ListItem,
  PageHeader,
  PublicShell,
  StatCard,
  Switch,
} from '@app/ui'
import type { Sample } from '../sample'

/**
 * A made-up app drawn with the same kit the owner's app is built from, so the preview on the
 * Design screen shows exactly how each choice looks. Its words come from the brief; the owner's
 * own screens are written when the app is built.
 */

const people = [
  { name: 'Thandi Mokoena', when: '09:30', tone: 'info' as const, status: 'New' },
  { name: 'Ayanda Nkosi', when: '10:15', tone: 'success' as const, status: 'Done' },
  { name: 'Pieter van Wyk', when: '11:40', tone: 'warning' as const, status: 'Waiting' },
  { name: 'Lindi Ngcobo', when: '13:05', tone: 'success' as const, status: 'Done' },
]

const initials = (name: string) =>
  name
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)

export function SampleDashboard({ sample, phone }: { sample: Sample; phone: boolean }) {
  return (
    <AppShell
      className={phone ? 'k-shell--phone' : undefined}
      brand={sample.brand}
      nav={sample.nav.map((item, n) => ({ ...item, href: `#${n}`, current: n === 0 }))}
      user={{ name: 'Lerato M.', detail: 'Owner' }}
    >
      <PageHeader title="Today" description="Wednesday 12 November" actions={<Button>Add {sample.item}</Button>} />
      <div className="dz-stats">
        {sample.stats.map((stat) => (
          <StatCard key={stat.label} label={stat.label} value={stat.value} change={stat.change} changeTone="success" />
        ))}
      </div>
      <Card padded={false}>
        <ItemList>
          {people.map((p) => (
            <ListItem
              key={p.name}
              leading={<span className="k-avatar k-avatar--sm">{initials(p.name)}</span>}
              title={p.name}
              subtitle={`${p.when} · ${sample.item.charAt(0).toUpperCase()}${sample.item.slice(1)}`}
              trailing={<Badge tone={p.tone}>{p.status}</Badge>}
            />
          ))}
        </ItemList>
      </Card>
      <Alert tone="info" title="Reminders are on">
        Customers get an SMS the day before.
      </Alert>
    </AppShell>
  )
}

export function SampleCustomerPage({ sample }: { sample: Sample }) {
  return (
    <PublicShell brand={sample.brand} width="narrow" actions={<Button size="sm">Sign in</Button>}>
      <div className="dz-public">
        <h1 className="k-h1">{sample.customer.title}</h1>
        <p className="k-text k-text--muted">{sample.customer.text}</p>
        <Card className="dz-form">
          <Field label="Your name">
            <Input placeholder="e.g. Naledi Khumalo" />
          </Field>
          <Field label="Mobile number" help="We send your confirmation here.">
            <Input defaultValue="082 555 0142" />
          </Field>
          <Switch label="Send me updates" description="One message a month at most." defaultChecked />
          <Button size="lg">{sample.customer.action}</Button>
          <Button variant="secondary">See prices</Button>
        </Card>
      </div>
    </PublicShell>
  )
}
