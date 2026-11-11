import { randomUUID } from 'node:crypto'

/**
 * Outside services sit behind one small interface each. The fake drivers accept everything
 * and send nothing; the gateway records every message in the message log either way.
 * Real drivers are written in phase 7.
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

const fakeSend = async (): Promise<SendResult> => ({ providerId: `fake-${randomUUID()}` })

const emailDrivers: Record<string, EmailDriver> = {
  fake: { name: 'fake', send: fakeSend },
}

const smsDrivers: Record<string, SmsDriver> = {
  fake: { name: 'fake', send: fakeSend },
}

function pick<T>(kind: string, drivers: Record<string, T>, name: string): T {
  const driver = drivers[name]
  if (!driver) throw new Error(`Unknown ${kind} driver "${name}". Available: ${Object.keys(drivers).join(', ')}`)
  return driver
}

export const emailDriver = (name: string) => pick('email', emailDrivers, name)
export const smsDriver = (name: string) => pick('SMS', smsDrivers, name)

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
  async setRecords(_domain, records) {
    for (const record of records) await store.set(record.host, record.type, record.value)
  },
})

export const dnsDriver = (name: string, store: FakeDnsStore) => pick('DNS', { fake: fakeDns(store) }, name)
export const registrarDriver = (name: string, store: FakeDnsStore) => pick('registrar', { fake: fakeRegistrar(store) }, name)
