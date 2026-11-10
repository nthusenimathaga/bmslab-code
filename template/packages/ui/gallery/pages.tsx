import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import {
  AppShell,
  Avatar,
  Badge,
  BookingFlow,
  BusinessHome,
  Button,
  Card,
  Checkout,
  DataTable,
  DescriptionList,
  DetailPage,
  Divider,
  EmptyState,
  Input,
  ItemList,
  KitProvider,
  ListItem,
  ListPage,
  Maintenance,
  NotFound,
  Pagination,
  PhoneInput,
  PublicShell,
  RadioGroup,
  SearchInput,
  Select,
  ServiceCard,
  SettingsPage,
  SettingsRow,
  SettingsSection,
  SlotPicker,
  Switch,
  Timeline,
  VatNumberInput,
  defaultOpeningHours,
  defaultTheme,
  fontFamilies,
  paymentMethods,
  type BookingStep,
  type CheckoutLine,
  type DataTableColumn,
  type FontName,
  type LinkProps,
  type NavItem,
  type Slot,
  type Theme,
} from '../src'
import { dateWords, formatPhone, formatRand } from '../src/formats'
import './pages.css'

const brand = 'Your Business'
const whatsapp = '+27821234567'

const fontNames = Object.keys(fontFamilies) as FontName[]

/**
 * The theme chosen in the gallery bar. It reaches this page only as the CSS variables the outer
 * KitProvider sets, so it is read back from them after every render and handed to the nested one.
 * The Layouts page does the same.
 */
function usePageTheme() {
  const probe = useRef<HTMLDivElement>(null)
  const [theme, setTheme] = useState<Theme>(defaultTheme)

  useLayoutEffect(() => {
    if (!probe.current) return
    const css = getComputedStyle(probe.current)
    const family = css.getPropertyValue('--k-font').trim()
    const radius = parseFloat(css.getPropertyValue('--k-radius'))
    const next: Theme = {
      accent: css.getPropertyValue('--k-primary').trim() || defaultTheme.accent,
      radius: Number.isFinite(radius) ? radius : defaultTheme.radius,
      font: fontNames.find((name) => fontFamilies[name] === family) ?? defaultTheme.font,
    }
    if (next.accent !== theme.accent || next.radius !== theme.radius || next.font !== theme.font) setTheme(next)
  })

  return [theme, probe] as const
}

/** Stands in for the app router's link: the gallery has no pages to go to, so a press goes nowhere. */
function DemoLink({ onClick, children, ...rest }: LinkProps) {
  return (
    <a
      {...rest}
      onClick={(event) => {
        event.preventDefault()
        onClick?.()
      }}
    >
      {children}
    </a>
  )
}

/** One template in a frame of fixed height, under the board's label for it. */
function Frame({ name, note, children }: { name: string; note: string; children: ReactNode }) {
  return (
    <div>
      <p className="gp-label">
        <span>{name}</span>
        <span>{note}</span>
      </p>
      <div className="gp-frame">{children}</div>
    </div>
  )
}

const sections = [
  { label: 'Today', href: '/today', icon: 'calendar' },
  { label: 'Clients', href: '/clients', icon: 'users' },
  { label: 'Orders', href: '/orders', icon: 'receipt' },
  { label: 'Payments', href: '/payments', icon: 'card' },
  { label: 'Settings', href: '/settings', icon: 'settings' },
] satisfies NavItem[]

/** The signed-in shell round a template, with one section marked as the current page. */
function Shell({ current, children }: { current: string; children: ReactNode }) {
  return (
    <AppShell
      brand={brand}
      nav={sections.map((item) => ({ ...item, current: item.label === current }))}
      user={{ name: 'Lerato M.', detail: 'Owner' }}
    >
      {children}
    </AppShell>
  )
}

type Client = { name: string; mobile: string; visits: number; spent: number }

const clients: Client[] = [
  { name: 'Thandi Mokoena', mobile: '+27821234567', visits: 12, spent: 984000 },
  { name: 'Ayanda Nkosi', mobile: '+27734567890', visits: 8, spent: 512000 },
  { name: 'Pieter van Wyk', mobile: '+27832221100', visits: 3, spent: 145000 },
  { name: 'Zanele Dube', mobile: '+27619876543', visits: 15, spent: 1130000 },
  { name: 'Lindi Ngcobo', mobile: '+27723450011', visits: 2, spent: 98000 },
  { name: 'Sipho Khumalo', mobile: '+27715550192', visits: 5, spent: 326000 },
]

const clientColumns: DataTableColumn<Client>[] = [
  {
    key: 'name',
    header: 'Name',
    rowHeader: true,
    sortValue: (client) => client.name,
    cell: (client) => <Avatar name={client.name} size="sm" showName className="gp-client" />,
  },
  { key: 'mobile', header: 'Mobile', cell: (client) => <span className="gp-muted">{formatPhone(client.mobile)}</span> },
  { key: 'visits', header: 'Visits', sortValue: (client) => client.visits },
  {
    key: 'spent',
    header: 'Spent',
    align: 'end',
    sortValue: (client) => client.spent,
    cell: (client) => formatRand(client.spent, { showCents: false }),
  },
]

function ListDemo() {
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const needle = query.trim().toLowerCase()
  const digits = needle.replace(/\s/g, '')
  const found = clients.filter(
    (client) =>
      client.name.toLowerCase().includes(needle) ||
      (digits !== '' && formatPhone(client.mobile).replace(/\s/g, '').includes(digits)),
  )

  return (
    <Shell current="Clients">
      <ListPage
        title="Clients"
        count={214}
        actions={
          <>
            <Button variant="secondary">Import</Button>
            <Button>Add client</Button>
          </>
        }
        toolbar={
          <>
            <SearchInput
              label="Search name or number"
              placeholder="Search name or number"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <Select
              label="Area"
              hideLabel
              defaultValue="all"
              options={[
                { value: 'all', label: 'All areas' },
                { value: 'soshanguve', label: 'Soshanguve' },
                { value: 'mabopane', label: 'Mabopane' },
              ]}
            />
            <Select
              label="Status"
              hideLabel
              defaultValue="active"
              options={[
                { value: 'active', label: 'Active' },
                { value: 'inactive', label: 'Not active' },
              ]}
            />
          </>
        }
        isEmpty={found.length === 0}
        empty={
          <EmptyState
            variant="search"
            title="No clients match"
            description="Try another name or number."
            action={{ label: 'Clear search', onAction: () => setQuery('') }}
          />
        }
        pagination={<Pagination page={page} pageCount={36} total={214} pageSize={6} onPageChange={setPage} />}
      >
        <DataTable
          caption="Clients"
          rows={found}
          rowKey={(client) => client.mobile}
          rowLabel={(client) => client.name}
          columns={clientColumns}
        />
      </ListPage>
    </Shell>
  )
}

const orderLines = [
  { name: 'Shea hair mask', quantity: 2, amount: 37800 },
  { name: 'Edge control', quantity: 1, amount: 12900 },
  { name: 'Satin bonnet', quantity: 4, amount: 64000 },
] satisfies CheckoutLine[]

const orderTotal = 114700
const orderVat = 14961
const collect = dateWords('2026-11-14')

function DetailDemo() {
  const [tab, setTab] = useState('items')
  return (
    <Shell current="Orders">
      <DetailPage
        breadcrumbs={[{ label: 'Orders', href: '/orders' }, { label: '#2051' }]}
        title="Order #2051"
        status={<Badge tone="warning">Ready to collect</Badge>}
        actions={
          <>
            <Button variant="secondary">Print</Button>
            <Button>Mark collected</Button>
          </>
        }
        tabs={[
          { id: 'items', label: 'Items' },
          { id: 'payments', label: 'Payments' },
          { id: 'activity', label: 'Activity' },
        ]}
        tab={tab}
        onTabChange={setTab}
        tabsLabel="Order"
        asideLabel="Customer and totals"
        aside={
          <Card>
            <div className="gp-side">
              <p className="gp-side-title">Customer</p>
              <p>
                Sipho Khumalo
                <span className="gp-muted gp-block">{formatPhone('+27715550192')}</span>
              </p>
              <Divider />
              <dl className="gp-side-rows">
                <div>
                  <dt>Total</dt>
                  <dd className="gp-strong">{formatRand(orderTotal)}</dd>
                </div>
                <div>
                  <dt>Paid</dt>
                  <dd>Instant EFT</dd>
                </div>
                <div>
                  <dt>Collect</dt>
                  <dd>{collect && `${collect.weekday} ${collect.day} ${collect.month}`}</dd>
                </div>
              </dl>
            </div>
          </Card>
        }
      >
        {tab === 'items' && (
          <ItemList aria-label="Items">
            {orderLines.map((line) => (
              <ListItem
                key={line.name}
                leading={<span className="gp-thumb" />}
                title={line.name}
                subtitle={`Qty ${line.quantity}`}
                trailing={<span className="gp-amount">{formatRand(line.amount)}</span>}
              />
            ))}
          </ItemList>
        )}
        {tab === 'payments' && (
          <ItemList aria-label="Payments">
            <ListItem
              title="Instant EFT"
              subtitle="Paid in full"
              trailing={<span className="gp-amount">{formatRand(orderTotal)}</span>}
            />
          </ItemList>
        )}
        {tab === 'activity' && (
          <Timeline
            items={[
              { title: 'Order packed and ready to collect', at: '2026-11-12T15:20:00+02:00', tone: 'warning' },
              { title: 'Paid by Instant EFT', at: '2026-11-12T09:42:00+02:00', tone: 'success' },
              { title: 'Order placed', at: '2026-11-12T09:40:00+02:00' },
            ]}
          />
        )}
      </DetailPage>
    </Shell>
  )
}

const settingsPages = ['Business', 'Team', 'Payments', 'Notifications', 'Privacy', 'Billing']

type BusinessSettings = {
  name: string
  vat: string | null
  pricesInclVat: boolean
  deposits: boolean
  holiday: boolean
}

const savedSettings: BusinessSettings = {
  name: "Lerato's Hair Studio",
  vat: '4123456789',
  pricesInclVat: true,
  deposits: true,
  holiday: false,
}

function SettingsDemo() {
  const [saved, setSaved] = useState(savedSettings)
  const [draft, setDraft] = useState(savedSettings)
  // The board draws the page with its Cancel and Save buttons, so the demo starts with a change waiting.
  const [touched, setTouched] = useState(true)
  // Lets Cancel reset the fields that hold their own text while it is typed.
  const [round, setRound] = useState(0)

  function change(patch: Partial<BusinessSettings>) {
    setDraft({ ...draft, ...patch })
    setTouched(true)
  }

  return (
    <Shell current="Settings">
      <SettingsPage
        title="Business details"
        nav={settingsPages.map((label, index) => ({
          label,
          href: `/settings/${label.toLowerCase()}`,
          current: index === 0,
        }))}
        dirty={touched}
        onSave={() => {
          setSaved(draft)
          setTouched(false)
        }}
        onDiscard={() => {
          setDraft(saved)
          setTouched(false)
          setRound(round + 1)
        }}
      >
        <SettingsSection
          key={round}
          aria-label="Business details"
          fields={
            <>
              <Input
                label="Trading name"
                value={draft.name}
                onChange={(event) => change({ name: event.target.value })}
              />
              <VatNumberInput label="VAT number" value={draft.vat} onChange={(vat) => change({ vat })} />
            </>
          }
        >
          <SettingsRow label="Show prices incl. VAT" help="Prices on your site include 15% VAT">
            {(control) => (
              <Switch
                {...control}
                checked={draft.pricesInclVat}
                onChange={(pricesInclVat) => change({ pricesInclVat })}
              />
            )}
          </SettingsRow>
          <SettingsRow label="Deposits" help="Ask for 30% when booking">
            {(control) => (
              <Switch {...control} checked={draft.deposits} onChange={(deposits) => change({ deposits })} />
            )}
          </SettingsRow>
          <SettingsRow label="Holiday mode" help="Pause new bookings">
            {(control) => <Switch {...control} checked={draft.holiday} onChange={(holiday) => change({ holiday })} />}
          </SettingsRow>
        </SettingsSection>
      </SettingsPage>
    </Shell>
  )
}

function CheckoutDemo() {
  const [paying, setPaying] = useState(false)
  return (
    <PublicShell brand={brand}>
      <Checkout
        lines={orderLines}
        rows={[{ label: 'Delivery', value: 'Collect' }]}
        vat={orderVat}
        total={orderTotal}
        methods={paymentMethods}
        paying={paying}
        onPay={() => {
          // Stands in for the hand-over to the payment provider.
          setPaying(true)
          setTimeout(() => setPaying(false), 1200)
        }}
      />
    </PublicShell>
  )
}

const bookingSteps: BookingStep[] = [
  { id: 'service', label: 'Choose a service' },
  { id: 'time', label: 'Pick a time' },
  { id: 'details', label: 'Your details' },
  { id: 'confirm', label: 'Check your booking' },
]

const rand = (cents: number) => formatRand(cents, { showCents: false })

/** The services to book. `summary` is the line the flow shows once one is chosen. */
const bookable = [
  {
    value: 'braids',
    label: 'Knotless braids',
    description: `from ${rand(95000)}`,
    summary: `Knotless braids · 4 h · ${rand(125000)}`,
  },
  {
    value: 'silk',
    label: 'Silk press',
    description: `from ${rand(45000)}`,
    summary: `Silk press · 1 h 30 min · ${rand(45000)}`,
  },
  {
    value: 'wash',
    label: 'Wash and set',
    description: `from ${rand(28000)}`,
    summary: `Wash and set · 1 h · ${rand(28000)}`,
  },
]

const bookingTimes = ['08:00', '09:30', '10:30', '12:00', '13:30', '15:00']
const bookingDays = ['2026-11-11', '2026-11-12', '2026-11-13', '2026-11-14', '2026-11-16'].map((date) => ({
  date,
  times: bookingTimes,
}))

function BookingDemo() {
  // The board shows the second step, with Thursday at 10:30 chosen.
  const [step, setStep] = useState('time')
  const [service, setService] = useState('braids')
  const [slot, setSlot] = useState<Slot | null>({ date: '2026-11-12', time: '10:30' })
  const [name, setName] = useState('')
  const [mobile, setMobile] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const at = bookingSteps.findIndex((s) => s.id === step)
  const chosen = bookable.find((s) => s.value === service) ?? bookable[0]!
  const day = slot ? dateWords(slot.date) : null
  const when = slot && day ? `${day.weekday} ${day.day} ${day.month} at ${slot.time}` : ''
  const last = at === bookingSteps.length - 1
  const ready = step === 'time' ? slot !== null : step === 'details' ? name.trim() !== '' && mobile !== null : true

  function next() {
    if (!last) return setStep(bookingSteps[at + 1]!.id)
    // Stands in for saving the booking, then starts the demo again.
    setLoading(true)
    setTimeout(() => {
      setLoading(false)
      setStep('time')
    }, 1200)
  }

  return (
    <PublicShell brand={brand} width="narrow">
      <BookingFlow
        steps={bookingSteps}
        current={step}
        summary={step === 'service' ? undefined : chosen.summary}
        onBack={() => setStep(bookingSteps[at - 1]!.id)}
        onContinue={next}
        canContinue={ready}
        continueLabel={last ? 'Confirm booking' : 'Continue'}
        loading={loading}
      >
        {step === 'service' && (
          <RadioGroup label="Service" hideLabel options={bookable} value={service} onChange={setService} />
        )}
        {step === 'time' && (
          <SlotPicker label="Day and time" hideLabel days={bookingDays} value={slot} onChange={setSlot} />
        )}
        {step === 'details' && (
          <>
            <Input label="Name" value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" />
            <PhoneInput label="Mobile number" value={mobile} onChange={setMobile} />
          </>
        )}
        {step === 'confirm' && (
          <Card padded={false}>
            <DescriptionList
              items={[
                { term: 'Service', detail: chosen.label },
                { term: 'When', detail: when },
                { term: 'Name', detail: name },
                { term: 'Mobile', detail: mobile ? formatPhone(mobile) : '' },
              ]}
            />
          </Card>
        )}
      </BookingFlow>
    </PublicShell>
  )
}

/** Stands in for the business's photo, as the board's striped box does. */
const heroImage = `data:image/svg+xml,${encodeURIComponent(
  [
    '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="440">',
    '<defs><pattern id="s" width="28" height="28" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">',
    '<rect width="14" height="28" fill="#F4F4F5"/><rect x="14" width="14" height="28" fill="#EDEDEF"/>',
    '</pattern></defs><rect width="100%" height="100%" fill="url(#s)"/>',
    '<text x="50%" y="50%" text-anchor="middle" font-family="monospace" font-size="16" fill="#71717A">hero image</text>',
    '</svg>',
  ].join(''),
)}`

const services = [
  { name: 'Knotless braids', price: 95000, duration: 240 },
  { name: 'Silk press', price: 45000, duration: 90 },
  { name: 'Wash and set', price: 28000, duration: 60 },
]

function HomeDemo() {
  return (
    <PublicShell
      brand={brand}
      actions={
        <>
          {/* In an app these are plain links that jump down the page. Here that would change the gallery's address. */}
          <DemoLink href="#services">Services</DemoLink>
          <DemoLink href="#gallery">Gallery</DemoLink>
          <DemoLink href="#contact">Contact</DemoLink>
          <Button size="sm">Book now</Button>
        </>
      }
      footer="Your Business · Soshanguve"
    >
      <BusinessHome
        name={brand}
        eyebrow="Soshanguve · Open today until 17:00"
        headline="Braids, silk press and natural hair care."
        tagline="Book online in a minute. Pay a deposit to hold your slot."
        image={heroImage}
        imageAlt=""
        primaryHref="/book"
        hours={defaultOpeningHours}
        phone={whatsapp}
        whatsapp={whatsapp}
        address={'Shop 14, Soshanguve Crossing\nSoshanguve, 0152'}
      >
        {services.map((service) => (
          <ServiceCard key={service.name} name={service.name} price={service.price} duration={service.duration} />
        ))}
      </BusinessHome>
    </PublicShell>
  )
}

/** The Page templates board: its eight pages in order, each in a frame that scrolls on its own. */
export function PagesDemo() {
  const [theme, probe] = usePageTheme()

  return (
    <div ref={probe} className="gp-pages">
      <KitProvider theme={theme} layout="sidebar" link={DemoLink}>
        <Frame name="<AppShell> · <ListPage>" note="records, search and filters, paging">
          <ListDemo />
        </Frame>
        <Frame name="<AppShell> · <DetailPage>" note="header, tabs, side summary">
          <DetailDemo />
        </Frame>
        <Frame
          name="<AppShell> · <SettingsPage> · <SettingsSection> · <SettingsRow>"
          note="section nav, grouped rows"
        >
          <SettingsDemo />
        </Frame>
        <Frame name="<PublicShell> · <Checkout>" note="summary and SA payment methods">
          <CheckoutDemo />
        </Frame>
        <Frame name='<PublicShell width="narrow"> · <BookingFlow>' note="public, mobile-first">
          <BookingDemo />
        </Frame>
        <Frame name="<PublicShell> · <BusinessHome>" note="public home for the business">
          <HomeDemo />
        </Frame>
        <Frame name="<PublicShell> · <NotFound>" note="404">
          <PublicShell brand={brand}>
            {/* The real button goes back one page, which would leave the gallery. */}
            <NotFound onBack={() => {}} />
          </PublicShell>
        </Frame>
        <Frame name="<PublicShell> · <Maintenance>" note="planned downtime or load-shedding">
          <PublicShell brand={brand}>
            <Maintenance backBy="14:00" whatsapp={whatsapp} />
          </PublicShell>
        </Frame>
      </KitProvider>
    </div>
  )
}
