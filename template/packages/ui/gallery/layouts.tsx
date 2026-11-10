import { useLayoutEffect, useRef, useState } from 'react'
import {
  AppShell,
  Avatar,
  Badge,
  Button,
  FilterNav,
  KitProvider,
  ListPane,
  ListPaneItem,
  PageHeader,
  SearchInput,
  defaultTheme,
  fontFamilies,
  type FontName,
  type LayoutName,
  type LinkProps,
  type NavItem,
  type Theme,
} from '../src'
import './layouts.css'
import { Section, Spec } from './parts'

type Choice = LayoutName | 'phone'

const dark = '#D9D9DE'
const white = '#FFFFFF'

/** The board's picker: each layout with a thumbnail made of blocks, given as colour and flex size. */
const choices: { id: Choice; title: string; detail: string; tag: string; parts: [string, string][] }[] = [
  {
    id: 'sidebar',
    title: 'Sidebar',
    detail: 'Nav on the left',
    tag: '<KitProvider layout="sidebar"> · <AppShell>',
    parts: [
      [dark, '0 0 26%'],
      [white, '1'],
    ],
  },
  {
    id: 'topbar',
    title: 'Top bar',
    detail: 'Nav across the top',
    tag: '<KitProvider layout="topbar"> · <AppShell>',
    parts: [
      [dark, '0 0 18%'],
      [white, '1'],
    ],
  },
  {
    id: 'rail',
    title: 'Icon rail',
    detail: 'Icons plus a filter column',
    tag: '<KitProvider layout="rail"> · <AppShell aside={<FilterNav>}>',
    parts: [
      [dark, '0 0 9%'],
      ['#E7E7EA', '0 0 26%'],
      [white, '1'],
    ],
  },
  {
    id: 'split',
    title: 'List and detail',
    detail: 'Pick on the left, read on the right',
    tag: '<KitProvider layout="split"> · <AppShell aside={<ListPane>}>',
    parts: [
      [dark, '0 0 20%'],
      ['#EFEFF1', '0 0 32%'],
      [white, '1'],
    ],
  },
  {
    id: 'phone',
    title: 'Mobile',
    detail: 'Bottom tabs on phones',
    tag: '<AppShell> · automatic below 768px, whatever the layout',
    parts: [[white, '0 0 34%']],
  },
]

const nav: NavItem[] = [
  { label: 'Today', href: '/today', icon: 'calendar', current: true },
  { label: 'Bookings', href: '/bookings', icon: 'clock' },
  { label: 'Clients', href: '/clients', icon: 'user' },
  { label: 'Payments', href: '/payments', icon: 'card' },
  { label: 'Messages', href: '/messages', icon: 'chat', count: 2 },
  { label: 'Settings', href: '/settings', icon: 'settings' },
]

const stats = [
  { label: 'Bookings', value: '8' },
  { label: 'Takings', value: 'R6 420' },
  { label: 'Deposits due', value: '3' },
]

const bookings = [
  { time: '09:00', name: 'Ayanda Nkosi', service: 'Silk press', status: 'Paid', phone: '071 555 0134' },
  { time: '10:30', name: 'Thandi Mokoena', service: 'Knotless braids', status: 'Deposit', phone: '082 123 4567' },
  { time: '13:00', name: 'Zanele Dube', service: 'Wash and set', status: 'Paid', phone: '083 555 0178' },
  { time: '14:30', name: 'Pieter van Wyk', service: 'Beard trim', status: 'At salon', phone: '072 555 0112' },
  { time: '16:00', name: 'Lindi Ngcobo', service: 'Cornrows', status: 'Deposit', phone: '084 555 0156' },
]

const filters = [
  { label: 'All today', count: 8 },
  { label: 'Unpaid', count: 3 },
  { label: 'Walk-ins', count: 1 },
  { label: 'Cancelled', count: 0 },
]

const fontNames = Object.keys(fontFamilies) as FontName[]

/**
 * The theme chosen in the gallery bar. It reaches this page only as the CSS variables the outer
 * KitProvider sets, so it is read back from them after every render and handed to the nested one.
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

function Stats({ compact = false, count = stats.length }: { compact?: boolean; count?: number }) {
  return (
    <div className={compact ? 'gl-stats gl-stats--compact' : 'gl-stats'}>
      {stats.slice(0, count).map((stat) => (
        <div key={stat.label} className="gl-stat">
          <p>{stat.label}</p>
          <p>{stat.value}</p>
        </div>
      ))}
    </div>
  )
}

function Bookings({ compact = false }: { compact?: boolean }) {
  return (
    <div className={compact ? 'gl-rows gl-rows--compact' : 'gl-rows'}>
      {bookings.map((booking) => (
        <div key={booking.time} className="gl-row">
          <span className="gl-time">{booking.time}</span>
          {!compact && <Avatar name={booking.name} />}
          <span className="gl-who">
            {booking.name}
            {!compact && <span className="gl-muted"> · {booking.service}</span>}
          </span>
          {!compact && <span className="gl-status">{booking.status}</span>}
        </div>
      ))}
    </div>
  )
}

/** The board's Today page, as each layout draws it. */
function TodayPage({ choice }: { choice: Choice }) {
  if (choice === 'phone') {
    return (
      <>
        <PageHeader title="Today" />
        <Stats compact count={2} />
        <Bookings compact />
      </>
    )
  }
  return (
    <>
      <PageHeader
        title="Today"
        actions={
          <>
            {choice !== 'rail' && (
              <Button variant="secondary" size="sm">
                Share link
              </Button>
            )}
            <Button size="sm">New booking</Button>
          </>
        }
      />
      {choice !== 'rail' && <Stats />}
      <Bookings />
    </>
  )
}

/** The detail side of list-and-detail: the client picked in the list. */
function ClientPage({ name }: { name: string }) {
  const client = bookings.find((booking) => booking.name === name) ?? bookings[0]!
  return (
    <>
      <div className="gl-client">
        <span aria-hidden="true">
          <Avatar name={client.name} size="lg" />
        </span>
        <PageHeader
          title={client.name}
          description={client.phone}
          actions={
            <>
              <Button variant="secondary" size="sm">
                Message
              </Button>
              <Button size="sm">Book</Button>
            </>
          }
        />
      </div>
      <Stats />
      <div className="gl-rows gl-ruled" />
    </>
  )
}

function Preview({ choice, theme }: { choice: Choice; theme: Theme }) {
  const [filter, setFilter] = useState('All today')
  const [client, setClient] = useState('Thandi Mokoena')
  const phone = choice === 'phone'

  const aside =
    choice === 'rail' ? (
      <FilterNav
        title="Bookings"
        search={<SearchInput placeholder="Search" />}
        items={filters.map((item) => ({
          ...item,
          current: item.label === filter,
          onSelect: () => setFilter(item.label),
        }))}
      />
    ) : choice === 'split' ? (
      <ListPane title="Clients" count={214}>
        {bookings.map((booking) => (
          <ListPaneItem
            key={booking.name}
            title={booking.name}
            detail={`Last visit ${booking.time}`}
            avatar={<Avatar name={booking.name} />}
            current={booking.name === client}
            onSelect={() => setClient(booking.name)}
          />
        ))}
      </ListPane>
    ) : undefined

  const shell = (
    // The phone look does not depend on the layout, so any of the four will do under it.
    <KitProvider layout={phone ? 'sidebar' : choice} theme={theme} link={DemoLink}>
      <AppShell
        className={phone ? 'k-shell--phone' : undefined}
        brand="Your Business"
        nav={nav}
        user={{ name: 'Lerato M.', detail: 'Owner', onSignOut: () => {} }}
        actions={
          choice === 'topbar' ? (
            <Button variant="ghost" size="sm" icon="bell" iconOnly aria-label="Notifications" />
          ) : undefined
        }
        aside={aside}
      >
        {choice === 'split' ? <ClientPage name={client} /> : <TodayPage choice={choice} />}
      </AppShell>
    </KitProvider>
  )

  if (!phone) return <div className="gl-frame">{shell}</div>
  return (
    <div className="gl-frame gl-frame--phone">
      <div className="gl-phone">{shell}</div>
      <p className="gl-note">
        On phones every layout falls back to this: top bar plus four bottom tabs, with the rest under More. Most
        owners run their business from a phone.
      </p>
    </div>
  )
}

/** The Layouts board: pick a shell and see it drawn, then the parts on their own. */
export function LayoutsDemo() {
  const [choice, setChoice] = useState<Choice>('sidebar')
  const [theme, probe] = usePageTheme()
  const chosen = choices.find((c) => c.id === choice) ?? choices[0]!

  return (
    <div ref={probe}>
      <div className="gl-picker" role="group" aria-label="Layout">
        {choices.map((c) => (
          <button
            key={c.id}
            type="button"
            className="gl-pick"
            aria-pressed={c.id === choice}
            onClick={() => setChoice(c.id)}
          >
            <span
              className={
                c.id === 'topbar' ? 'gl-thumb gl-thumb--column' : c.id === 'phone' ? 'gl-thumb gl-thumb--center' : 'gl-thumb'
              }
            >
              {c.parts.map(([background, flex], index) => (
                <span key={index} style={{ background, flex }} />
              ))}
            </span>
            <span>
              <span className="gl-pick-title">{c.title}</span>
              <span className="gl-pick-detail">{c.detail}</span>
            </span>
          </button>
        ))}
      </div>

      <p className="gl-tag">{chosen.tag}</p>
      <Preview choice={choice} theme={theme} />

      <div className="gl-uses">
        <div>
          <b>Sidebar</b>Best default. Room for 6–10 sections and a footer for the account.
        </div>
        <div>
          <b>Top bar</b>Simple apps with 3–5 sections, like a shop or a church giving page.
        </div>
        <div>
          <b>Icon rail</b>Busy daily tools: bookings, orders, a till. The second column holds filters.
        </div>
        <div>
          <b>List and detail</b>Clients, messages, tickets — anything you open one at a time.
        </div>
      </div>

      <Section title="Parts">
        <Spec label="<PageHeader title description actions>">
          <PageHeader
            title="Clients"
            description="214 people have booked with you"
            actions={
              <Button size="sm" icon="plus">
                Add client
              </Button>
            }
          />
        </Spec>
        <Spec label="<FilterNav title items>">
          <FilterNav
            className="gl-part"
            title="Orders"
            items={[
              { label: 'To pack', count: 4, current: true },
              { label: 'Out for delivery', count: 2 },
              { label: 'Delivered', count: 31 },
            ]}
          />
        </Spec>
        <Spec label="<ListPane> · <ListPaneItem meta>">
          <div className="gl-part">
            <ListPane title="Messages" count={2}>
              <ListPaneItem
                title="Zanele Dube"
                detail="Can I move my booking to Friday?"
                avatar={<Avatar name="Zanele Dube" />}
                meta="09:12"
                current
              />
              <ListPaneItem
                title="Pieter van Wyk"
                detail="Thanks, see you at half past two"
                avatar={<Avatar name="Pieter van Wyk" />}
                meta={<Badge tone="info">New</Badge>}
              />
            </ListPane>
          </div>
        </Spec>
      </Section>
    </div>
  )
}
