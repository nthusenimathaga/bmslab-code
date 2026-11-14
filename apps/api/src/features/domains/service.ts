import { schema, type Db } from '@bms/db'
import { dnsDriver, registrarDriver, type FakeDnsStore, type Resolved } from '@bms/providers'
import { domainPrices, type Address, type DnsRecord, type DomainOffer, type Domains } from '@bms/shared/publish'
import type { Paid } from '@bms/shared/account'
import { rand } from '@bms/shared/numbers'
import { and, eq, isNull, lt, sql } from 'drizzle-orm'
import type { FastifyBaseLogger } from 'fastify'
import type { AppsConfig } from '../../core/config'
import { refuse, type Member } from '../../core/http'
import type { Notifier } from '../../core/notify'
import type { AppService } from '../apps/service'
import type { BillingService } from '../billing/service'
import { findApp } from '../briefs/service'
import { HOSTNAME } from '../edge/service'

/**
 * An app's addresses. Every app has its own bmslab address. An owner can connect a domain
 * they already have, by adding one DNS record where they bought it, or buy one here, which
 * the platform points at the app itself. A domain serves nothing until it is seen to point at
 * the app; then the owner can make it the primary address, and the others redirect to it.
 *
 * DNS and the registrar are drivers. The fake ones keep what "exists" in the fake_dns table.
 */

const MINUTE = 60_000
const HOUR = 60 * MINUTE

/** Endings that take a name directly under them, beside the single-label ones such as .com. */
const twoPart = ['co.za', 'org.za', 'net.za', 'web.za', 'ac.za', 'gov.za', 'co.uk', 'org.uk', 'com.au', 'co.ke', 'com.ng', 'co.bw', 'com.na']

/** The part of a host that is bought as one name: leratohair.co.za for book.leratohair.co.za. */
export function registrable(host: string): string {
  const labels = host.split('.')
  const ending = twoPart.find((e) => host.endsWith(`.${e}`))
  return labels.slice(-(ending ? 3 : 2)).join('.')
}

/** The record that points a host at an app: an alias for a subdomain, an address for a bare domain. */
export function recordFor(host: string, target: string, edgeIp: string): DnsRecord {
  const base = registrable(host)
  return host === base ? { type: 'A', name: '@', value: edgeIp } : { type: 'CNAME', name: host.slice(0, -base.length - 1), value: target }
}

/** A domain as someone typed it: no scheme, path or capitals. Null when it is not a hostname. */
export function hostOf(input: string): string | null {
  const host = input
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/[/?#].*$/, '')
    .replace(/\.$/, '')
  return HOSTNAME.test(host) ? host : null
}

/** Names to offer for what someone searched: the name itself under each ending we sell. */
export function suggestions(query: string): string[] {
  const typed = hostOf(query)
  const label = (typed ? registrable(typed).split('.')[0]! : query.toLowerCase().replace(/[^a-z0-9-]+/g, '')).replace(/^-+|-+$/g, '').slice(0, 50)
  if (label.length < 2) return []
  const names = [`${label}.co.za`, `${label}online.co.za`, `${label}.com`, `${label}.africa`]
  const exact = typed && registrable(typed)
  return exact && priceOf(exact) !== null ? [exact, ...names.filter((n) => n !== exact)] : names
}

const priceOf = (domain: string) => domainPrices[domain.split('.').slice(1).join('.')] ?? null

export function createDomainService(deps: { db: Db; config: AppsConfig; apps: AppService; log: FastifyBaseLogger; billing?: BillingService; notify?: Notifier }) {
  const { db, config, apps, log } = deps

  const store: FakeDnsStore = {
    get: (host) => db.select({ type: schema.fakeDns.type, value: schema.fakeDns.value }).from(schema.fakeDns).where(eq(schema.fakeDns.host, host)),
    async set(host, type, value) {
      await db.insert(schema.fakeDns).values({ host, type, value }).onConflictDoUpdate({ target: [schema.fakeDns.host, schema.fakeDns.type], set: { value } })
    },
  }
  const dns = dnsDriver(config.DNS_DRIVER, store)
  const registrar = registrarDriver(config.REGISTRAR_DRIVER, store)
  const selling = registrar.name !== 'none'
  const notSelling = () => refuse(409, 'not_selling', 'Buying a web address here is not available yet. Link one you already have.')

  const ownHost = (slug: string) => `${slug}.${config.APPS_DOMAIN}`
  const clean = (name: string) => name.toLowerCase().replace(/\.$/, '')

  /** Look the domain's record up now. Marks it verified once it points at the app. */
  async function check(domain: typeof schema.domains.$inferSelect, slug: string) {
    const found = await dns.resolve(domain.host).catch((err: unknown): Resolved => {
      log.warn({ err, host: domain.host }, 'DNS could not be read')
      return { cname: [], a: [] }
    })
    const points = found.cname.map(clean).includes(ownHost(slug)) || found.a.includes(config.EDGE_IP)
    await db
      .update(schema.domains)
      .set({ lastCheckedAt: new Date(), ...(points && !domain.verifiedAt && { verifiedAt: new Date() }) })
      .where(eq(schema.domains.host, domain.host))
    if (points && !domain.verifiedAt) await apps.addressesChanged(domain.appId)
    return points
  }

  /** An app that has its address, or a refusal: there is nothing to point a domain at before then. */
  async function built(viewer: Member, appId: string) {
    const app = await findApp(db, viewer, appId)
    if (!app.slug) throw refuse(409, 'not_built', 'App not ready yet.')
    return { ...app, slug: app.slug }
  }

  async function owned(viewer: Member, appId: string, host: string) {
    const app = await built(viewer, appId)
    const [domain] = await db
      .select()
      .from(schema.domains)
      .where(and(eq(schema.domains.host, host), eq(schema.domains.appId, app.id)))
      .limit(1)
    if (!domain) throw refuse(404, 'not_found', 'This app has no such web address.')
    return { app, domain }
  }

  return {
    async list(viewer: Member, appId: string): Promise<Domains> {
      const app = await findApp(db, viewer, appId)
      const canEdit = viewer.role !== 'viewer'
      if (!app.slug) return { addresses: [], pending: [], canEdit, canBuy: selling && viewer.role === 'owner' }
      const live = await apps.running(app.id, 'live')
      const test = await apps.running(app.id, 'test')
      const domains = await db.select().from(schema.domains).where(eq(schema.domains.appId, app.id)).orderBy(schema.domains.createdAt)
      const primary = new URL(await apps.primaryUrl({ ...app, slug: app.slug })).host
      const up: Pick<Address, 'status' | 'tone'> = app.pausedAt ? { status: 'Paused', tone: 'grey' } : live ? { status: 'Online & secure', tone: 'green' } : { status: 'Not online yet', tone: 'grey' }
      const own = ownHost(app.slug)
      return {
        addresses: [
          { host: own, url: apps.liveUrl(app.slug), kind: 'own', primary: primary === own, verified: true, ...up },
          ...domains.map(
            (d): Address => ({
              host: d.host,
              url: `https://${d.host}`,
              kind: 'domain',
              primary: primary === d.host,
              verified: Boolean(d.verifiedAt),
              ...(d.verifiedAt ? up : { status: 'Waiting for domain setup', tone: 'orange' }),
            }),
          ),
          { host: new URL(apps.previewUrl(app.slug)).host, url: apps.previewUrl(app.slug), kind: 'test', primary: false, verified: false, status: test ? 'Test version (private)' : 'Not built yet', tone: test ? 'green' : 'grey' },
        ],
        pending: domains.filter((d) => !d.verifiedAt).map((d) => ({ host: d.host, registrable: registrable(d.host), record: d.record, lastCheckedAt: d.lastCheckedAt?.toISOString() ?? null })),
        canEdit,
        canBuy: selling && viewer.role === 'owner',
      }
    },

    /** Connect a domain the owner already has. It waits for its DNS record. */
    async connect(viewer: Member, appId: string, input: string) {
      const app = await built(viewer, appId)
      const host = hostOf(input)
      const studio = new URL(config.STUDIO_URL).host
      if (!host) throw refuse(400, 'invalid', 'Enter a web address, such as www.yourbusiness.co.za.')
      if (host === config.APPS_DOMAIN || host.endsWith(`.${config.APPS_DOMAIN}`) || host === studio || host.endsWith(`.${registrable(studio)}`)) {
        throw refuse(400, 'invalid', 'That address belongs to BMS. Enter a web address of your own.')
      }
      const added = await db
        .insert(schema.domains)
        .values({ host, appId: app.id, record: recordFor(host, ownHost(app.slug), config.EDGE_IP), createdBy: viewer.user.id })
        .onConflictDoNothing()
        .returning()
      if (!added.length) throw refuse(409, 'taken', 'That address is already linked to an app.')
      await check(added[0]!, app.slug)
    },

    /** "Check again": look now instead of waiting for the next look. */
    async checkNow(viewer: Member, appId: string, host: string) {
      const { app, domain } = await owned(viewer, appId, host)
      return { verified: await check(domain, app.slug) }
    },

    async remove(viewer: Member, appId: string, host: string) {
      const { app, domain } = await owned(viewer, appId, host)
      await db.delete(schema.domains).where(eq(schema.domains.host, domain.host))
      if (app.primaryHost === domain.host) await db.update(schema.apps).set({ primaryHost: null }).where(eq(schema.apps.id, app.id))
      if (domain.verifiedAt) await apps.addressesChanged(app.id)
    },

    /** Make one of the app's addresses the one customers are sent to. The others redirect to it. */
    async setPrimary(viewer: Member, appId: string, host: string) {
      const app = await built(viewer, appId)
      if (host !== ownHost(app.slug)) {
        const { domain } = await owned(viewer, appId, host)
        if (!domain.verifiedAt) throw refuse(409, 'not_verified', 'That web address is not linked yet. Add its DNS details first.')
      }
      await db
        .update(schema.apps)
        .set({ primaryHost: host === ownHost(app.slug) ? null : host })
        .where(eq(schema.apps.id, app.id))
      await apps.addressesChanged(app.id)
    },

    /** Names that could be bought for what the owner typed, with what a year of each costs. */
    async search(viewer: Member, appId: string, query: string): Promise<DomainOffer[]> {
      await built(viewer, appId)
      if (!selling) throw notSelling()
      const names = suggestions(query)
      if (!names.length) return []
      const free = await registrar.available(names)
      const ours = await db.select({ host: schema.domains.host }).from(schema.domains)
      return names.map((domain) => ({ domain, available: Boolean(free[domain]) && !ours.some((d) => d.host === domain), priceCents: priceOf(domain)! }))
    },

    /**
     * Buy domains. The card is charged first; a domain is registered only once PayFast says the
     * money moved (see registerPaid). Answers whether it is paid, or where the owner pays.
     */
    async buy(viewer: Member, appId: string, wanted: string[]): Promise<Paid> {
      const app = await built(viewer, appId)
      if (!selling) throw notSelling()
      const names = [...new Set(wanted.map((d) => hostOf(d)))]
      if (!names.length || names.some((d) => !d || registrable(d) !== d || priceOf(d) === null)) throw refuse(400, 'invalid', 'Choose from the domains in the list.')
      const free = await registrar.available(names as string[])
      const taken = names.find((d) => !free[d!])
      if (taken) throw refuse(409, 'taken', `${taken} has just been taken. Search again for another.`)
      if (!deps.billing) throw new Error('Buying a domain needs the billing service')
      return deps.billing.charge(viewer, {
        kind: 'domain',
        description: `${names.join(', ')} · 1 year`,
        amountCents: (names as string[]).reduce((sum, d) => sum + priceOf(d)!, 0),
        domain: names.join(','),
        appId: app.id,
      })
    },

    /**
     * A domain invoice was paid. A name the app does not have yet is registered in the
     * business's name, its bare name and its www are pointed at the app through the registrar,
     * and both count as verified. A name it has already is renewed for another year.
     */
    async registerPaid(invoice: { domain: string | null; appId: string | null; workspaceId: string; createdBy: string | null }) {
      const [app] = invoice.appId ? await db.select().from(schema.apps).where(eq(schema.apps.id, invoice.appId)).limit(1) : []
      if (!app?.slug || !invoice.domain) throw new Error('A paid domain invoice names no app or no domain')
      const [workspace] = await db.select().from(schema.workspaces).where(eq(schema.workspaces.id, invoice.workspaceId)).limit(1)
      const [buyer] = invoice.createdBy ? await db.select({ email: schema.users.email }).from(schema.users).where(eq(schema.users.id, invoice.createdBy)).limit(1) : []
      for (const domain of invoice.domain.split(',')) {
        const [have] = await db.select().from(schema.domains).where(and(eq(schema.domains.host, domain), eq(schema.domains.bought, true))).limit(1)
        if (have) {
          const { expiresAt } = await registrar.renew(domain, have.expiresAt ?? new Date())
          await db.update(schema.domains).set({ expiresAt, nudgedAt: null }).where(eq(schema.domains.host, domain))
          continue
        }
        const { expiresAt } = await registrar.register(domain, { name: workspace?.name ?? app.name, email: buyer?.email ?? '', phone: workspace?.phone ?? null })
        const www = `www.${domain}`
        await registrar.setRecords(domain, [
          { host: domain, type: 'A', value: config.EDGE_IP },
          { host: www, type: 'CNAME', value: ownHost(app.slug) },
        ])
        const now = new Date()
        const row = { appId: app.id, verifiedAt: now, lastCheckedAt: now, createdBy: invoice.createdBy }
        await db
          .insert(schema.domains)
          .values([
            { ...row, host: domain, record: recordFor(domain, ownHost(app.slug), config.EDGE_IP), bought: true, priceCents: priceOf(domain), expiresAt },
            { ...row, host: www, record: recordFor(www, ownHost(app.slug), config.EDGE_IP) },
          ])
          .onConflictDoNothing()
      }
      await apps.addressesChanged(app.id)
    },

    /** Whether the edge may get a certificate for a host: only for a domain that is verified. */
    async serves(host: string): Promise<boolean> {
      const [domain] = await db
        .select({ host: schema.domains.host })
        .from(schema.domains)
        .innerJoin(schema.apps, eq(schema.apps.id, schema.domains.appId))
        .where(and(eq(schema.domains.host, host.toLowerCase()), sql`${schema.domains.verifiedAt} is not null`, isNull(schema.apps.deletedAt)))
        .limit(1)
      return Boolean(domain)
    },

    /**
     * Look again at the domains that are waiting: every few minutes in a domain's first hour,
     * then hourly for three days. After that only "Check again" looks.
     */
    async tick() {
      const waiting = await db
        .select({ domain: schema.domains, slug: schema.apps.slug })
        .from(schema.domains)
        .innerJoin(schema.apps, eq(schema.apps.id, schema.domains.appId))
        .where(and(isNull(schema.domains.verifiedAt), isNull(schema.apps.deletedAt)))
      for (const { domain, slug } of waiting) {
        const age = Date.now() - domain.createdAt.getTime()
        const since = Date.now() - (domain.lastCheckedAt?.getTime() ?? 0)
        const due = age < HOUR ? since > 3 * MINUTE : age < 72 * HOUR && since > HOUR
        if (slug && due) await check(domain, slug).catch((err: unknown) => log.error(err))
      }
    },

    /**
     * What follows the calendar, looked at every hour: an owner is told when a domain's record
     * is still missing after three days, a bought domain's owner is reminded a month before it
     * runs out, and it is renewed on the saved card in its last week.
     */
    async renewals(now = new Date()) {
      const tell = async (appId: string, subject: string, text: string) => {
        const [app] = await db.select({ workspaceId: schema.apps.workspaceId }).from(schema.apps).where(and(eq(schema.apps.id, appId), isNull(schema.apps.deletedAt))).limit(1)
        if (app) await deps.notify?.tell(app.workspaceId, 'attention', { subject, text, path: `/apps/${appId}?view=dashboard&section=domain` })
      }
      const nudge = (host: string) => db.update(schema.domains).set({ nudgedAt: now }).where(eq(schema.domains.host, host))
      const day = (date: Date) => date.toLocaleDateString('en-ZA', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Johannesburg' })

      const lost = await db
        .select()
        .from(schema.domains)
        .where(and(isNull(schema.domains.verifiedAt), isNull(schema.domains.nudgedAt), lt(schema.domains.createdAt, new Date(now.getTime() - 72 * HOUR))))
      for (const domain of lost) {
        await nudge(domain.host)
        await tell(domain.appId, `${domain.host} is not connected yet`, `We still cannot see the DNS details for ${domain.host}, three days after you added them. Check them where you bought the web address, or ask us to set it up for you from the Web Address page.`)
      }

      const ending = await db
        .select()
        .from(schema.domains)
        .where(and(eq(schema.domains.bought, true), lt(schema.domains.expiresAt, new Date(now.getTime() + 30 * 24 * HOUR))))
      for (const domain of ending) {
        const left = domain.expiresAt!.getTime() - now.getTime()
        if (!domain.nudgedAt) {
          await nudge(domain.host)
          await tell(domain.appId, `${domain.host} renews on ${day(domain.expiresAt!)}`, `${domain.host} runs out on ${day(domain.expiresAt!)}. A week before, we renew it for another year on your saved card (${rand(domain.priceCents ?? 0)}). Nothing to do unless your card has changed.`)
          continue
        }
        // One try at renewing, in the last week. nudgedAt inside that week means it was tried.
        if (left > 7 * 24 * HOUR || left < 0 || domain.expiresAt!.getTime() - domain.nudgedAt.getTime() <= 7 * 24 * HOUR) continue
        await nudge(domain.host)
        const [app] = await db.select({ workspaceId: schema.apps.workspaceId }).from(schema.apps).where(eq(schema.apps.id, domain.appId)).limit(1)
        const renewed = app?.workspaceId && deps.billing ? await deps.billing.chargeSaved(app.workspaceId, { kind: 'domain', description: `${domain.host} · renewal for 1 year`, amountCents: domain.priceCents ?? 0, domain: domain.host, appId: domain.appId }) : false
        if (!renewed) await tell(domain.appId, `${domain.host} could not be renewed`, `We could not charge your card to renew ${domain.host}, which runs out on ${day(domain.expiresAt!)}. Pay the renewal on the Billing page to keep the web address.`)
      }
    },

    /** Stand in for an owner adding a record where they bought their domain. For the fake DNS driver only. */
    fakeRecord: (host: string, type: string, value: string) => store.set(host, type, value),
  }
}

export type DomainService = ReturnType<typeof createDomainService>
