import { wanted, type Brief } from '@bms/shared/brief'
import type { IconName } from '@app/ui'

/** What the Design screen's sample app shows, taken from the owner's brief so it looks like their kind of app. */
export type Sample = {
  brand: string
  /** The menu; the main list carries a count of new ones. */
  nav: { label: string; icon: IconName; count?: number }[]
  stats: { label: string; value: string; change?: string }[]
  /** What a row in the list is, e.g. "booking". */
  item: string
  customer: { title: string; text: string; action: string }
}

/** Words in a list's name, and the icon that suits it. The first match wins. */
const icons: [RegExp, IconName][] = [
  [/book|appoint|schedul|session|class|event/, 'calendar'],
  [/order|deliver|pickup|parcel|trip|route/, 'truck'],
  [/pay|invoice|sale|quote|receipt/, 'receipt'],
  [/product|stock|item|menu|price|rental|equipment/, 'tag'],
  [/customer|client|member|patient|student|guest/, 'users'],
  [/staff|stylist|driver|team|employee|worker|teacher/, 'user'],
  [/message|chat|enquir/, 'chat'],
  [/time|slot|hour|shift|roster/, 'clock'],
  [/type|categor|kind/, 'tag'],
  [/car|vehicle|fleet/, 'truck'],
  [/service|job|repair|task|work/, 'wrench'],
]

/** What the customer page asks for, by the kind of business. */
const asks: [RegExp, Sample['customer']][] = [
  [/book|appoint|salon|hair|beauty|clinic|spa|class|session/, { title: 'Book a time', text: 'Pick a service and a time that suits you.', action: 'Book now' }],
  [/rent|hire/, { title: 'Check a date', text: 'Tell us the date and what you need.', action: 'Send request' }],
  [/order|deliver|courier|pickup|food|shop|store/, { title: 'Place an order', text: 'Tell us what you need and where it goes.', action: 'Send order' }],
]

const general: Sample['customer'] = { title: 'Get in touch', text: 'Tell us what you need and we will reply today.', action: 'Send request' }

const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1)
const single = (word: string) => word.replace(/ies$/, 'y').replace(/(ss|sh|ch|x)es$/, '$1').replace(/([^s])s$/, '$1')
const iconFor = (name: string): IconName => icons.find(([words]) => words.test(name))?.[1] ?? 'file'

export function sampleFor(brief: Brief, fallbackName: string): Sample {
  const lists = brief.tables.map((t) => t.toLowerCase().replace(/_/g, ' ')).slice(0, 4)
  // The list the day revolves around: bookings or orders rather than the services they are for.
  const first = lists.find((t) => /book|appoint|order|request|job|rental|sale|enquir|trip|deliver/.test(t)) ?? lists[0] ?? 'requests'
  const second = lists.find((t) => t !== first && /customer|client|member|patient|student|guest/.test(t)) ?? 'customers'
  const paid = wanted(brief.services.payments)
  const about = [brief.business.type, ...brief.tables, ...brief.features.map((f) => f.name)].join(' ').toLowerCase()

  const nav: Sample['nav'] = [{ label: 'Today', icon: 'calendar' }, ...lists.map((t) => ({ label: capital(t), icon: iconFor(t), ...(t === first && { count: 2 }) }))]
  if (!lists.some((t) => t === second)) nav.push({ label: capital(second), icon: 'users' })
  if (paid && !lists.some((t) => /pay/.test(t))) nav.push({ label: 'Payments', icon: 'card' })
  nav.push({ label: 'Settings', icon: 'settings' })

  return {
    brand: brief.appName ?? fallbackName,
    nav: nav.slice(0, 6),
    stats: [
      { label: `New ${first}`, value: '8', change: '+3' },
      paid ? { label: 'This month', value: 'R12 400', change: '+12%' } : { label: `${capital(first)} this month`, value: '46', change: '+12%' },
      { label: capital(second), value: '214' },
    ],
    item: single(first),
    customer: asks.find(([words]) => words.test(about))?.[1] ?? general,
  }
}
