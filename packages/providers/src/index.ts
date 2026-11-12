import { randomUUID } from 'node:crypto'
import { Resolver } from 'node:dns/promises'
import { bulksmsDriver } from './bulksms'
import { payfastApi, type PayfastKeys } from './payfast'
import { resendDriver } from './resend'

export * from './bulksms'
export * from './payfast'
export * from './resend'

/**
 * Outside services sit behind one small interface each. The fake drivers accept everything
 * and send nothing; whoever calls a driver records the message either way. The real drivers
 * (Resend, BulkSMS, PayFast) are written from each provider's own documentation.
 *
 * Domains have two: DNS, which says where a name points, and the registrar, which sells names
 * and sets the records of the ones it sold. Their fake drivers keep what "exists" in a small
 * store the platform hands them, so a name the fake registrar registered resolves in the fake DNS.
 */

export type SendResult = {
  /** The provider's own reference for the message. */
  providerId: string
}

export type EmailMessage = {
  from: string
  fromName: string
  replyTo?: string
  to: string
  subject: string
  text: string
  html?: string
  /** Extra headers, such as List-Unsubscribe on marketing mail. */
  headers?: Record<string, string>
  /** The same key sent twice is one email, so a retry cannot send a second copy. */
  idempotencyKey?: string
  /** Files sent with the email, their content in base64. */
  attachments?: { filename: string; content: string }[]
}

export interface EmailDriver {
  readonly name: string
  send(message: EmailMessage): Promise<SendResult>
}

export type SmsMessage = {
  /** E.164, such as +27821234567. */
  to: string
  text: string
}

export interface SmsDriver {
  readonly name: string
  send(message: SmsMessage): Promise<SendResult>
}

/** The keys the real drivers need. A driver that is not chosen needs none. */
export type DriverKeys = { resendKey?: string; bulksmsToken?: string }

const fakeSend = async (): Promise<SendResult> => ({ providerId: `fake-${randomUUID()}` })

function pick<T>(kind: string, drivers: Record<string, () => T>, name: string): T {
  const driver = drivers[name]
  if (!driver) throw new Error(`Unknown ${kind} driver "${name}". Available: ${Object.keys(drivers).join(', ')}`)
  return driver()
}

const needed = (value: string | undefined, name: string) => {
  if (!value) throw new Error(`${name} is needed for the driver that was chosen`)
  return value
}

export const emailDriver = (name: string, keys: DriverKeys = {}): EmailDriver =>
  pick('email', { fake: () => ({ name: 'fake', send: fakeSend }), resend: () => resendDriver(needed(keys.resendKey, 'A Resend API key')) }, name)

export const smsDriver = (name: string, keys: DriverKeys = {}): SmsDriver =>
  pick('SMS', { fake: () => ({ name: 'fake', send: fakeSend }), bulksms: () => bulksmsDriver(needed(keys.bulksmsToken, 'A BulkSMS API token')) }, name)

/** Charges a card that was saved earlier, by its token. */
export interface CardDriver {
  readonly name: string
  charge(token: string, charge: { amountCents: number; itemName: string; reference: string }): Promise<{ ok: true; paymentId: string } | { ok: false; reason: string }>
}

/** The fake card driver charges any card, except one whose token starts with "declined". */
export const cardDriver = (name: string, payfast: { keys: PayfastKeys; sandbox: boolean }): CardDriver =>
  pick<CardDriver>(
    'card',
    {
      fake: () => ({
        name: 'fake',
        charge: async (token) => (token.startsWith('declined') ? { ok: false, reason: 'The card was declined.' } : { ok: true, paymentId: `fake-${randomUUID()}` }),
      }),
      payfast: () => ({ name: 'payfast', charge: payfastApi(payfast.keys, payfast.sandbox).charge }),
    },
    name,
  )

/** Where a name points: the names it is an alias of and the addresses it has. Both empty when it has no record. */
export type Resolved = { cname: string[]; a: string[] }

export interface DnsDriver {
  readonly name: string
  resolve(host: string): Promise<Resolved>
}

export type Registrant = { name: string; email: string; phone: string | null }

export interface RegistrarDriver {
  readonly name: string
  /** Which of these names can still be registered. */
  available(domains: string[]): Promise<Record<string, boolean>>
  /** Register a name for a year in the business's own name. */
  register(domain: string, registrant: Registrant): Promise<{ expiresAt: Date }>
  /** Pay for another year of a registered name. */
  renew(domain: string, from: Date): Promise<{ expiresAt: Date }>
  /** Set a registered name's records, replacing what was there. */
  setRecords(domain: string, records: { host: string; type: 'A' | 'CNAME'; value: string }[]): Promise<void>
}

/** What the fake DNS and registrar remember. The platform keeps it in its own database. */
export interface FakeDnsStore {
  get(host: string): Promise<{ type: string; value: string }[]>
  set(host: string, type: string, value: string): Promise<void>
}

const fakeDns = (store: FakeDnsStore): DnsDriver => ({
  name: 'fake',
  async resolve(host) {
    const records = await store.get(host)
    const of = (type: string) => records.filter((r) => r.type === type).map((r) => r.value)
    return { cname: of('CNAME'), a: of('A') }
  },
})

const fakeRegistrar = (store: FakeDnsStore): RegistrarDriver => ({
  name: 'fake',
  async available(domains) {
    const taken = await Promise.all(domains.map(async (d) => (await store.get(d)).some((r) => r.type === 'REGISTERED')))
    return Object.fromEntries(domains.map((d, i) => [d, !taken[i]]))
  },
  async register(domain, registrant) {
    await store.set(domain, 'REGISTERED', registrant.name)
    return { expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000) }
  },
  async renew(_domain, from) {
    return { expiresAt: new Date(from.getTime() + 365 * 24 * 60 * 60 * 1000) }
  },
  async setRecords(_domain, records) {
    for (const record of records) await store.set(record.host, record.type, record.value)
  },
})

/** Where a name points on the public internet, asked of public resolvers so no cache on the node is in the way. */
const publicDns = (): DnsDriver => {
  const resolver = new Resolver({ timeout: 5000, tries: 2 })
  resolver.setServers(['1.1.1.1', '8.8.8.8'])
  // A name with no record of that type is an empty answer, not a failure.
  const none = (err: { code?: string }) => {
    if (err.code === 'ENODATA' || err.code === 'ENOTFOUND') return [] as string[]
    throw err
  }
  return {
    name: 'public',
    async resolve(host) {
      const [cname, a] = await Promise.all([resolver.resolveCname(host).catch(none), resolver.resolve4(host).catch(none)])
      return { cname, a }
    },
  }
}

/** No registrar: owners connect a domain they already have, and buying one is switched off. */
const noRegistrar = (): RegistrarDriver => {
  const off = async (): Promise<never> => {
    throw new Error('Buying domains is switched off (REGISTRAR_DRIVER=none)')
  }
  return { name: 'none', available: off, register: off, renew: off, setRecords: off }
}

export const dnsDriver = (name: string, store: FakeDnsStore) => pick('DNS', { fake: () => fakeDns(store), public: publicDns }, name)
export const registrarDriver = (name: string, store: FakeDnsStore) => pick('registrar', { fake: () => fakeRegistrar(store), none: noRegistrar }, name)
