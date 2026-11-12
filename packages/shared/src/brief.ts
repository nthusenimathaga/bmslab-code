import { z } from 'zod'

/**
 * The brief: what an app should be, as structured fields. The chat and the guided questions
 * both fill it in, the summary page shows it, and the planner reads it. It describes any kind
 * of app: who uses it, what it must do, the rules it follows and the services it needs.
 * Nothing here touches Node, so the studio's pages use the same code as the API.
 */

export const paymentProviders = ['payfast', 'yoco', 'paystack', 'none'] as const
export type PaymentProvider = (typeof paymentProviders)[number]

/** The value of a field the owner has answered with "no", as opposed to one not answered yet. */
export const NONE = 'none'

const text = (max: number) => z.string().trim().min(1).max(max)
const answer = text(240).nullable()
/** One thing the app does, or one rule it follows: a short name and what it means. */
const item = z.object({ name: text(60), detail: text(240) })
export type BriefItem = z.infer<typeof item>

export const briefSchema = z.object({
  appName: text(60).nullable(),
  summary: text(800).nullable(),
  business: z.object({ name: text(120), type: answer, town: answer }),
  /** The problem the app solves and what a good outcome looks like. */
  goal: text(400).nullable(),
  users: z.array(z.object({ role: text(40), does: text(240) })).max(8),
  /** What the app must do, in the order it should be built. */
  features: z.array(item).max(14),
  /** The business's own rules the app must follow. Many apps have none. */
  rules: z.array(item).max(14),
  services: z.object({ payments: z.enum(paymentProviders).nullable(), sms: answer, email: answer }),
  /** The things the app keeps track of. */
  tables: z.array(text(40)).max(20),
  layout: answer,
  domain: answer,
})
export type Brief = z.infer<typeof briefSchema>

/** One answer the owner can pick instead of typing. */
export type BriefOption = { label: string; description?: string }

/** One turn of the briefing conversation. */
export type BriefMessage = {
  role: 'user' | 'assistant'
  text: string
  /** A smaller line under a question. */
  hint?: string
  /** Answers offered with a question. The owner can always type their own instead. */
  options?: BriefOption[]
  /** Several options may be picked, rather than exactly one. */
  multi?: boolean
  /** The checklist item a scripted question is about. */
  asks?: string
  /** A file the owner attached to this message. */
  attachment?: { key: string; name: string; type: string }
}

export function emptyBrief(business: { name: string; type: string | null; town: string | null }): Brief {
  return {
    appName: null,
    summary: null,
    business,
    goal: null,
    users: [],
    features: [],
    rules: [],
    services: { payments: null, sms: null, email: null },
    tables: [],
    layout: null,
    domain: null,
  }
}

/** True when the owner asked for this, false when it is unanswered or answered "none". */
export const wanted = (value: string | null): value is string => value !== null && value.toLowerCase() !== NONE

export const paymentLabels: Record<PaymentProvider, string> = {
  payfast: 'PayFast',
  yoco: 'Yoco',
  paystack: 'Paystack',
  none: 'No app payments',
}

// ---------------------------------------------------------------------------------------
// What a brief still needs

export type ChecklistItem = { key: string; label: string; value: string | null }

/** The things every brief must say before a plan can be made, with what it says so far. */
export function checklist(brief: Brief): ChecklistItem[] {
  const { business, services } = brief
  const messages = [wanted(services.sms) && `SMS: ${services.sms}`, wanted(services.email) && `Email: ${services.email}`]
    .filter(Boolean)
    .join('. ')
  return [
    { key: 'business', label: 'Business', value: [business.type ?? business.name, business.town].filter(Boolean).join(', ') },
    { key: 'goal', label: 'Goal', value: brief.goal },
    { key: 'users', label: 'Users', value: brief.users.length ? brief.users.map((u) => u.role).join(', ') : null },
    { key: 'features', label: 'What it does', value: brief.features.length ? brief.features.map((f) => f.name).join(', ') : null },
    { key: 'payments', label: 'Payments', value: services.payments && paymentLabels[services.payments] },
    {
      key: 'messages',
      label: 'Messages',
      value: messages || (services.sms === null && services.email === null ? null : 'No messages'),
    },
  ]
}

/** The checklist items still unanswered. A plan needs this to be empty. */
export const missing = (brief: Brief) => checklist(brief).filter((entry) => entry.value === null)

const possessive = /['’]s$/i

/** A working name for the app, from the business name and a word for what the app does. */
export function suggestAppName(brief: Brief, kind = 'App'): string {
  const first = (brief.business.name.split(/\s+/)[0] ?? '').replace(possessive, '')
  return `${first} ${kind}`.trim().slice(0, 60)
}

/** Fill in what code can work out by itself, so a finished checklist is a brief a plan can be made from. */
export const completeBrief = (brief: Brief): Brief => ({
  ...brief,
  appName: brief.appName ?? suggestAppName(brief),
  summary: brief.summary ?? brief.goal,
})

// ---------------------------------------------------------------------------------------
// The summary page

export type BriefRow = { label: string; value: string }
export type BriefSection = { key: 'users' | 'features' | 'rules' | 'services' | 'data'; heading: string; rows: BriefRow[] }

const orNotSet = (value: string | null) => (value === null ? 'Not set' : wanted(value) ? value : 'None')

export function briefSections(brief: Brief): BriefSection[] {
  const { services } = brief
  const rows = (items: BriefItem[], none: string) =>
    items.length ? items.map((i) => ({ label: i.name, value: i.detail })) : [{ label: none, value: '' }]
  return [
    {
      key: 'users',
      heading: 'Users',
      rows: brief.users.length ? brief.users.map((u) => ({ label: u.role, value: u.does })) : [{ label: 'Not set', value: '' }],
    },
    { key: 'features', heading: 'What it does', rows: rows(brief.features, 'Not set') },
    { key: 'rules', heading: 'Rules', rows: rows(brief.rules, 'None') },
    {
      key: 'services',
      heading: 'Services',
      rows: [
        {
          label: 'Payments',
          value: services.payments
            ? services.payments === 'none'
              ? paymentLabels.none
              : `${paymentLabels[services.payments]}, your own account`
            : 'Not set',
        },
        { label: 'SMS', value: orNotSet(services.sms) },
        { label: 'Email', value: orNotSet(services.email) },
      ],
    },
    { key: 'data', heading: 'Database', rows: [{ label: 'Keeps track of', value: brief.tables.join(', ') || 'Not set' }] },
  ]
}

// ---------------------------------------------------------------------------------------
// Setting one field from text, which is how the briefing agent writes to the brief

export const briefFields = [
  'appName',
  'summary',
  'business.type',
  'business.town',
  'goal',
  'users',
  'features',
  'rules',
  'services.payments',
  'services.sms',
  'services.email',
  'tables',
  'layout',
  'domain',
] as const
export type BriefField = (typeof briefFields)[number]

const lines = (value: string) =>
  value
    .split('\n')
    .map((line) => line.replace(/^\s*[-*•\d.)]+\s+/, '').trim())
    .filter(Boolean)

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** "Clients: book and pay" on each line, or just the roles separated by commas. */
export function parseUsers(value: string): Brief['users'] {
  const parts = value.includes(':') ? lines(value) : value.split(/,|\band\b|\n/)
  return parts
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const [role = '', ...rest] = part.split(':')
      return { role: capital(role.trim()), does: rest.join(':').trim() || 'Uses the app' }
    })
}

/** "Name: what it means" on each line. A line with no colon is its own name. */
export function parseItems(value: string): BriefItem[] {
  return lines(value).map((line) => {
    const [name = '', ...rest] = line.split(':')
    const detail = rest.join(':').trim()
    return { name: capital(name.trim()).slice(0, 60), detail: detail || line }
  })
}

export const parseList = (value: string) =>
  value
    .split(/,|\n/)
    .map((entry) => entry.trim())
    .filter(Boolean)

/**
 * Return the brief with one field changed. Throws with a plain reason if the value does not fit,
 * so whoever set it (a person or the agent) can try again.
 */
export function setBriefField(brief: Brief, field: BriefField, value: string): Brief {
  const next = structuredClone(brief)
  const [group, key] = field.split('.') as [string, string | undefined]
  const empty = value.trim().toLowerCase() === NONE
  const parsed: unknown =
    field === 'users'
      ? parseUsers(value)
      : field === 'features' || field === 'rules'
        ? empty
          ? []
          : parseItems(value)
        : field === 'tables'
          ? parseList(value)
          : field === 'services.payments'
            ? value.trim().toLowerCase()
            : value
  if (key) (next as unknown as Record<string, Record<string, unknown>>)[group]![key] = parsed
  else (next as unknown as Record<string, unknown>)[group] = parsed

  const checked = briefSchema.safeParse(next)
  if (!checked.success) {
    const issue = checked.error.issues[0]
    throw new Error(`${field}: ${issue?.message ?? 'not a valid value'}`)
  }
  return checked.data
}

/** The ideas on the empty apps page. */
export const ideas = [
    'Collection & delivery tracker',
  'Bookings with deposits',
  'Client loyalty card',
  'Stock tracker',
  'Staff rosters',
    'Quotes & invoices',
    'Job cards (track work, drivers & parts)',
  'Online order form',
  'Customer sign-ups',
  'Expense tracker',
    'Membership & fees',
]
