import { createHmac, timingSafeEqual } from 'node:crypto'
import { schema, type Db } from '@bms/db'
import { bulksmsEvents, emailDriver, resendEvent, smsDriver, type EmailMessage } from '@bms/providers'
import { BOUNCE_LIMIT, BULK_RECIPIENTS_PER_HOUR, COMPLAINT_LIMIT, RATE_MIN_EMAILS, isStop, marketingBlocked } from '@bms/shared/limits'
import { number } from '@bms/shared/numbers'
import { monthWindow } from '@bms/shared/usage'
import { and, asc, desc, eq, gte, inArray, sql } from 'drizzle-orm'
import type { FastifyBaseLogger, FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { AppEvents } from './app-events'
import type { GatewayConfig } from './config'
import { mayReceiveTest, tenantOf, type Tenant } from './tenant'

/**
 * Email and SMS. An app asks; the gateway decides whether the message may go, sends it and
 * records what happened. The rules are the same for every app and none can be switched off
 * from an app's code:
 *   - an app BMS has stopped sends nothing;
 *   - a Test version reaches only the team and its testers;
 *   - nobody who opted out is written to again, and a text to them is never sent;
 *   - marketing needs the app to have declared it, the person's recorded consent, and an hour
 *     the law allows;
 *   - a workspace's apps share a monthly allowance of texts and emails, Test and Online
 *     together, then any top-ups it bought; past both, nothing more is sent until the month
 *     resets. All apps together have an hourly limit on email, under which the rest wait.
 *     A sign-in code by SMS that is refused for this reason goes by email instead, where the
 *     person has an address: the app's own sign-in does that.
 * Two Safety checks watch the sending itself. An app whose mail bounces or draws complaints too
 * often is stopped, and an app that writes to many different people within an hour is flagged
 * for a person at BMS to look at.
 * What the providers report afterwards (delivered, bounced, complained, a reply of STOP) comes
 * back through the webhooks at the bottom and lands in the same log.
 */

/** A refusal the app is told about, in words its owner can read in the message log. */
class Refused extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message)
  }
}

/** Statuses that mean a message went out, or will: the ones that count against a limit. */
const counted = ['sent', 'delivered', 'bounced', 'complained', 'queued'] as const

const emailBody = z.object({
  to: z.email(),
  subject: z.string().min(1).max(200),
  text: z.string().min(1).max(100_000),
  html: z.string().max(500_000).optional(),
  replyTo: z.email().optional(),
  marketing: z.boolean().optional(),
})

const smsBody = z.object({
  to: z.string().regex(/^\+[1-9]\d{7,14}$/),
  text: z.string().min(1).max(600),
  marketing: z.boolean().optional(),
})

const contactBody = z.object({ contact: z.string().trim().min(3).max(320), how: z.string().trim().min(1).max(200).optional() })
const contactOf = (input: string) => input.trim().toLowerCase()

export function createMessages(deps: { db: Db; config: GatewayConfig; events: AppEvents; log: FastifyBaseLogger }) {
  const { db, config, log } = deps
  const emails = emailDriver(config.EMAIL_DRIVER, { resendKey: config.RESEND_KEY })
  const texts = smsDriver(config.SMS_DRIVER, { bulksmsToken: config.BULKSMS_TOKEN })

  // An unsubscribe link names the app and the address, signed so nobody can unsubscribe someone else.
  const sign = (text: string) => createHmac('sha256', config.SECRETS_KEY).update(`unsubscribe:${text}`).digest('base64url')
  const unsubscribeUrl = (tenant: Tenant, address: string) => {
    const who = Buffer.from(JSON.stringify([tenant.appId, address])).toString('base64url')
    return `${config.HOOKS_URL}/unsubscribe/${who}.${sign(who)}`
  }

  const sentSince = async (where: ReturnType<typeof and>) => {
    const [row] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.messageLog).where(and(where, inArray(schema.messageLog.status, [...counted])))
    return row?.n ?? 0
  }

  /** Why this message may not go, as a Refused, or nothing when it may. */
  async function check(tenant: Tenant, message: { channel: 'email' | 'sms'; recipient: string; marketing: boolean }) {
    if (tenant.stopped) throw new Refused(403, 'stopped', tenant.stopped)

    const [optOut] = await db
      .select({ source: schema.optOuts.source })
      .from(schema.optOuts)
      .where(and(eq(schema.optOuts.appId, tenant.appId), eq(schema.optOuts.contact, message.recipient)))
      .limit(1)
    // A text to someone who said STOP is never sent. An address that bounced or complained gets
    // no mail at all; one that unsubscribed still gets what it needs, such as a sign-in code.
    if (optOut && (message.channel === 'sms' || message.marketing || optOut.source === 'bounce' || optOut.source === 'complaint')) {
      throw new Refused(403, 'opted_out', optOut.source === 'bounce' ? 'Mail to this address bounced, so nothing more is sent to it.' : 'Unsubscribed')
    }

    if (message.marketing) {
      if (!tenant.manifest?.capabilities.some((c) => c === 'marketing')) {
        throw new Refused(403, 'not_declared', 'Promo messages not enabled for this app.')
      }
      const [consent] = await db
        .select({ contact: schema.consents.contact })
        .from(schema.consents)
        .where(and(eq(schema.consents.appId, tenant.appId), eq(schema.consents.contact, message.recipient)))
        .limit(1)
      if (!consent) throw new Refused(403, 'no_consent', 'Didn’t agree to promos')
      const hours = marketingBlocked()
      if (hours) throw new Refused(403, 'outside_hours', hours)
    }

    return allowance(tenant, message.channel)
  }

  /**
   * Room for one more message this month: within the allowance, or paid by a top-up, oldest
   * first. Gives the top-up it used, to hand back if the provider then refuses the message.
   */
  async function allowance(tenant: Tenant, channel: 'email' | 'sms'): Promise<{ topUpId: string | null }> {
    const month = monthWindow(new Date(), tenant.anchorAt)
    const mine = tenant.workspaceId
      ? sql`${schema.messageLog.appId} in (select id from apps where workspace_id = ${tenant.workspaceId})`
      : eq(schema.messageLog.appId, tenant.appId)
    const used = await sentSince(and(mine, eq(schema.messageLog.channel, channel), gte(schema.messageLog.createdAt, month.start)))
    if (used < tenant.allowance[channel]) return { topUpId: null }
    if (tenant.workspaceId) {
      const { rows } = await db.execute<{ id: string }>(sql`
        update message_top_ups set used = used + 1
        where id = (
          select id from message_top_ups
          where workspace_id = ${tenant.workspaceId} and channel = ${channel} and expires_at > now() and used < amount
          order by created_at limit 1 for update skip locked
        )
        returning id`)
      if (rows[0]) return { topUpId: rows[0].id }
    }
    const name = channel === 'sms' ? 'SMS' : 'emails'
    throw new Refused(402, `${channel}_used_up`, `This month’s ${number(tenant.allowance[channel])} ${name} are used up. The owner can top up on the Billing page.`)
  }

  /** Give back a top-up's message that was never sent. */
  const handBack = (topUpId: string | null) => (topUpId ? db.update(schema.messageTopUps).set({ used: sql`${schema.messageTopUps.used} - 1` }).where(eq(schema.messageTopUps.id, topUpId)) : null)

  const emailsThisHour = () => sentSince(and(eq(schema.messageLog.channel, 'email'), sql`${schema.messageLog.status} <> 'queued'`, gte(schema.messageLog.createdAt, sql`now() - interval '1 hour'`)))

  type Outgoing = { channel: 'email'; recipient: string; subject: string; body: string; marketing: boolean; email: EmailMessage } | { channel: 'sms'; recipient: string; body: string; marketing: boolean }

  /** Decide, send and record one message. Gives its id in the log, or throws a Refused the app is told about. */
  async function deliver(tenant: Tenant, message: Outgoing): Promise<{ id: string }> {
    const { channel, recipient, body, marketing } = message
    const row = { appId: tenant.appId, env: tenant.env, channel, recipient, subject: message.channel === 'email' ? message.subject : null, body, marketing, driver: channel === 'email' ? emails.name : texts.name }
    const log_ = async (more: { status: schema.MessageState; detail?: string; providerId?: string | null; payload?: unknown }) => {
      const [saved] = await db.insert(schema.messageLog).values({ ...row, ...more }).returning({ id: schema.messageLog.id })
      return { id: saved!.id }
    }

    // A Test message to someone who is not on the team or a tester is recorded and not sent; the
    // app is told nothing different, so it behaves in Test as it will in Live.
    if (tenant.env === 'test' && !tenant.stopped && !(await mayReceiveTest(db, tenant, recipient))) return log_({ status: 'dropped' })

    let paid: { topUpId: string | null }
    try {
      paid = await check(tenant, message)
    } catch (err) {
      if (err instanceof Refused) await log_({ status: 'refused', detail: err.message })
      throw err
    }

    if (message.channel === 'email' && (await emailsThisHour()) >= config.EMAIL_HOURLY_CAP) {
      return log_({ status: 'queued', detail: 'Queued (busy hour)', payload: message.email })
    }

    const result = await (message.channel === 'email' ? emails.send(message.email) : texts.send({ to: recipient, text: body })).catch((err: Error) => err)
    if (result instanceof Error) {
      log.error(result)
      await handBack(paid.topUpId)
      await log_({ status: 'failed', detail: 'The provider did not accept it.' })
      throw new Refused(502, 'send_failed', 'The message could not be sent.')
    }
    const sent = await log_({ status: 'sent', providerId: result.providerId })
    if (tenant.env === 'live') await watchBulk(tenant, channel).catch((err: unknown) => log.error(err))
    return sent
  }

  /** Record something a Safety check on sending found, for the admin console, and say so in the audit log. */
  async function flag(app: { appId: string; workspaceId: string | null; name: string }, found: { rule: string; reason: string; evidence: string; done: string }) {
    await db.insert(schema.safetyFlags).values({ workspaceId: app.workspaceId, appId: app.appId, source: 'sending', severity: 'medium', ...found })
    await db.insert(schema.auditLog).values({ actor: 'system', who: 'System', role: 'Safety', action: `Flagged ${app.name}: ${found.reason}`, origin: 'gateway', workspaceId: app.workspaceId, appId: app.appId })
  }

  /**
   * Flag a Live app that writes to many different people within an hour: the mark of a list
   * that was imported, not of customers being served. Nothing is stopped; a person looks.
   * An app is flagged for this once.
   */
  async function watchBulk(tenant: Tenant, channel: 'email' | 'sms') {
    const [hour] = await db
      .select({ people: sql<number>`count(distinct ${schema.messageLog.recipient})::int` })
      .from(schema.messageLog)
      .where(and(eq(schema.messageLog.appId, tenant.appId), eq(schema.messageLog.env, 'live'), eq(schema.messageLog.channel, channel), inArray(schema.messageLog.status, [...counted]), gte(schema.messageLog.createdAt, sql`now() - interval '1 hour'`)))
    if (!hour || hour.people < BULK_RECIPIENTS_PER_HOUR) return
    const [known] = await db.select({ id: schema.safetyFlags.id }).from(schema.safetyFlags).where(and(eq(schema.safetyFlags.appId, tenant.appId), eq(schema.safetyFlags.rule, 'bulk-sending'))).limit(1)
    if (known) return
    await flag(tenant, {
      rule: 'bulk-sending',
      reason: 'The app wrote to many different people within an hour, so it is not clear each of them asked to hear from it.',
      evidence: `${hour.people} different ${channel === 'sms' ? 'numbers were texted' : 'addresses were emailed'} in the last hour`,
      done: 'Nothing was stopped. Sending stays inside the workspace’s monthly allowance and the hourly cap on email.',
    })
  }

  /** Send the emails that were waiting, oldest first, while this hour has room. */
  async function drain() {
    const room = config.EMAIL_HOURLY_CAP - (await emailsThisHour())
    if (room <= 0) return
    const waiting = await db.select().from(schema.messageLog).where(eq(schema.messageLog.status, 'queued')).orderBy(asc(schema.messageLog.createdAt)).limit(room)
    for (const row of waiting) {
      // Only the pass that takes the row out of the queue sends it.
      const [mine] = await db
        .update(schema.messageLog)
        .set({ status: 'sent', detail: null, payload: null, createdAt: new Date() })
        .where(and(eq(schema.messageLog.id, row.id), eq(schema.messageLog.status, 'queued')))
        .returning({ id: schema.messageLog.id })
      if (!mine) continue
      const result = await emails.send({ ...(row.payload as EmailMessage), idempotencyKey: row.id }).catch((err: Error) => err)
      const failed = result instanceof Error
      if (failed) log.error(result)
      await db
        .update(schema.messageLog)
        .set(failed ? { status: 'failed', detail: 'The provider did not accept it.' } : { providerId: result.providerId })
        .where(eq(schema.messageLog.id, row.id))
    }
  }

  /** Record that a person must not be written to again. The first reason given is kept. */
  const optOut = (appId: string, contact: string, source: (typeof schema.optOuts.$inferInsert)['source']) =>
    db.insert(schema.optOuts).values({ appId, contact, source }).onConflictDoNothing()

  /**
   * Stop an app whose mail bounces or draws complaints too often. One app's bad list would
   * otherwise get the mail account every app shares paused.
   */
  async function watchRates(appId: string) {
    const [week] = await db
      .select({
        total: sql<number>`count(*)::int`,
        bounced: sql<number>`count(*) filter (where ${schema.messageLog.status} = 'bounced')::int`,
        complained: sql<number>`count(*) filter (where ${schema.messageLog.status} = 'complained')::int`,
      })
      .from(schema.messageLog)
      .where(and(eq(schema.messageLog.appId, appId), eq(schema.messageLog.channel, 'email'), eq(schema.messageLog.env, 'live'), inArray(schema.messageLog.status, ['sent', 'delivered', 'bounced', 'complained']), gte(schema.messageLog.createdAt, sql`now() - interval '7 days'`)))
    if (!week || week.total < RATE_MIN_EMAILS) return
    const why = week.bounced / week.total >= BOUNCE_LIMIT ? 'Too many of this app’s emails bounced' : week.complained / week.total >= COMPLAINT_LIMIT ? 'Too many people marked this app’s emails as spam' : null
    if (!why) return
    const [stopped] = await db
      .update(schema.apps)
      .set({ stoppedAt: new Date(), stoppedReason: `${why}, so sending is stopped until BMS has looked. Contact us from the Help page.` })
      .where(and(eq(schema.apps.id, appId), sql`${schema.apps.stoppedAt} is null`))
      .returning({ appId: schema.apps.id, workspaceId: schema.apps.workspaceId, name: schema.apps.name })
    if (!stopped) return
    log.warn(`app ${appId} stopped: ${why}`)
    // The API tells the owners once it sees this flag.
    await flag(stopped, { rule: 'bounces', reason: `${why}.`, evidence: `Of ${week.total} emails in the last week, ${week.bounced} bounced and ${week.complained} were marked as spam`, done: 'Your app still works, but messaging is paused.' })
  }

  function routes(app: FastifyInstance) {
    const refused = (err: unknown) => {
      if (err instanceof Refused) return { status: err.status, body: { code: err.code, message: err.message } }
      throw err
    }

    app.post('/v1/email', async (req, reply) => {
      const body = emailBody.safeParse(req.body)
      if (!body.success) return reply.code(400).send({ code: 'invalid_message', message: body.error.issues[0]!.message })
      const { tenant } = req
      const { to, subject, replyTo } = body.data
      const marketing = body.data.marketing ?? false
      const recipient = to.toLowerCase()
      // Marketing mail always says how to stop it, in the body and in the header mail apps read.
      const stop = marketing ? unsubscribeUrl(tenant, recipient) : null
      const text = stop ? `${body.data.text}\n\n—\nYou get this because you agreed to hear from ${tenant.name}. Unsubscribe: ${stop}` : body.data.text
      const html = stop && body.data.html ? `${body.data.html}<p style="font-size:12px;color:#666">You get this because you agreed to hear from ${tenant.name.replace(/[&<>]/g, '')}. <a href="${stop}">Unsubscribe</a></p>` : body.data.html
      const email: EmailMessage = {
        from: `${tenant.slug}@${config.MAIL_DOMAIN}`,
        fromName: tenant.name,
        replyTo,
        to: recipient,
        subject,
        text,
        html,
        ...(stop && { headers: { 'List-Unsubscribe': `<${stop}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } }),
      }
      return deliver(tenant, { channel: 'email', recipient, subject, body: text, marketing, email }).catch((err: unknown) => {
        const no = refused(err)
        return reply.code(no.status).send(no.body)
      })
    })

    app.post('/v1/sms', async (req, reply) => {
      const body = smsBody.safeParse(req.body)
      if (!body.success) return reply.code(400).send({ code: 'invalid_message', message: body.error.issues[0]!.message })
      const { tenant } = req
      const marketing = body.data.marketing ?? false
      // South African networks carry no sender names, so the business name opens every message.
      const text = `${tenant.name}: ${body.data.text}${marketing ? ' Reply STOP to opt out.' : ''}`
      return deliver(tenant, { channel: 'sms', recipient: body.data.to, body: text, marketing }).catch((err: unknown) => {
        const no = refused(err)
        return reply.code(no.status).send(no.body)
      })
    })

    // The app records that someone agreed to receive its marketing, and how.
    app.post('/v1/consents', async (req, reply) => {
      const body = contactBody.safeParse(req.body)
      if (!body.success || !body.data.how) return reply.code(400).send({ code: 'invalid', message: 'Give the contact and how they agreed.' })
      const contact = contactOf(body.data.contact)
      await db.insert(schema.consents).values({ appId: req.tenant.appId, contact, how: body.data.how }).onConflictDoNothing()
      // Agreeing again undoes an earlier opt-out, but not a bounce or a complaint.
      await db.delete(schema.optOuts).where(and(eq(schema.optOuts.appId, req.tenant.appId), eq(schema.optOuts.contact, contact), inArray(schema.optOuts.source, ['stop', 'unsubscribe', 'app'])))
      return reply.code(204).send()
    })

    // Someone told the business itself, by phone or in person, to stop.
    app.delete('/v1/consents', async (req, reply) => {
      const body = contactBody.safeParse(req.body)
      if (!body.success) return reply.code(400).send({ code: 'invalid', message: 'Give the contact.' })
      const contact = contactOf(body.data.contact)
      await db.delete(schema.consents).where(and(eq(schema.consents.appId, req.tenant.appId), eq(schema.consents.contact, contact)))
      await optOut(req.tenant.appId, contact, 'app')
      return reply.code(204).send()
    })
  }

  /** Public routes: what providers and people outside call. Bodies are kept as text, for the signature checks. */
  function hooks(app: FastifyInstance) {
    // Resend: what became of an email.
    app.post('/hooks/resend', async (req, reply) => {
      if (!config.RESEND_WEBHOOK_SECRET) return reply.code(404).send()
      const header = (name: string) => (typeof req.headers[name] === 'string' ? (req.headers[name] as string) : undefined)
      const event = resendEvent(req.body as string, { id: header('svix-id'), timestamp: header('svix-timestamp'), signature: header('svix-signature') }, config.RESEND_WEBHOOK_SECRET)
      if (!event) return reply.code(401).send({ code: 'bad_signature', message: 'That webhook is not signed by Resend.' })
      if (event.type === 'other' || !event.emailId) return { ok: true }
      const [message] = await db
        .update(schema.messageLog)
        .set({ status: event.type })
        .where(and(eq(schema.messageLog.providerId, event.emailId), eq(schema.messageLog.channel, 'email')))
        .returning({ appId: schema.messageLog.appId, recipient: schema.messageLog.recipient })
      if (message && (event.type === 'complained' || (event.type === 'bounced' && event.permanent))) {
        await optOut(message.appId, message.recipient, event.type === 'bounced' ? 'bounce' : 'complaint')
        await watchRates(message.appId)
      }
      return { ok: true }
    })

    // BulkSMS: delivery reports and replies. It does not sign, so the secret is in the address.
    app.post<{ Querystring: { secret?: string } }>('/hooks/bulksms', async (req, reply) => {
      const secret = config.BULKSMS_WEBHOOK_SECRET
      const given = Buffer.from(req.query.secret ?? '')
      if (!secret || given.length !== secret.length || !timingSafeEqual(given, Buffer.from(secret))) return reply.code(401).send({ code: 'bad_secret', message: 'That webhook does not carry the secret.' })
      for (const event of bulksmsEvents(req.body as string)) {
        if (event.kind === 'status') {
          await db
            .update(schema.messageLog)
            .set({ status: event.status, detail: event.status === 'failed' ? `The network could not deliver it${event.detail ? ` (${event.detail.toLowerCase().replace(/_/g, ' ')})` : ''}.` : null })
            .where(and(eq(schema.messageLog.providerId, event.id), eq(schema.messageLog.channel, 'sms')))
          continue
        }
        // A reply belongs to the app whose text it answers; failing that, the app that texted this number last.
        const [sent] = await db
          .select({ appId: schema.messageLog.appId, env: schema.messageLog.env })
          .from(schema.messageLog)
          .where(and(eq(schema.messageLog.channel, 'sms'), event.sentId ? eq(schema.messageLog.providerId, event.sentId) : eq(schema.messageLog.recipient, event.from)))
          .orderBy(desc(schema.messageLog.createdAt))
          .limit(1)
        const tenant = sent && (await tenantOf(db, sent.appId, sent.env))
        if (!tenant) continue
        if (!isStop(event.text)) {
          await deps.events.tell(tenant, { type: 'sms.reply', from: event.from, text: event.text })
          continue
        }
        const [fresh] = await optOut(tenant.appId, event.from, 'stop').returning({ contact: schema.optOuts.contact })
        if (!fresh) continue
        // The law asks for a confirmation that names the business. It is the last text they get.
        const text = `${tenant.name}: You have opted out and will not receive further messages.`
        const result = await texts.send({ to: event.from, text }).catch((err: Error) => err)
        await db.insert(schema.messageLog).values({ appId: tenant.appId, env: tenant.env, channel: 'sms', recipient: event.from, body: text, driver: texts.name, status: result instanceof Error ? 'failed' : 'sent', providerId: result instanceof Error ? null : result.providerId })
      }
      return { ok: true }
    })

    // The unsubscribe link in marketing mail. Opening it asks; posting it (which mail apps do by themselves) unsubscribes.
    const who = (token: string) => {
      const [packed, signature] = token.split('.')
      if (!packed || !signature || signature !== sign(packed)) return null
      const [appId, address] = JSON.parse(Buffer.from(packed, 'base64url').toString()) as [string, string]
      return { appId, address }
    }
    const page = (title: string, more: string) =>
      `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title></head><body style="font-family:system-ui,sans-serif;text-align:center;padding:48px 16px"><h1 style="font-size:20px">${title}</h1>${more}</body></html>`
    app.get<{ Params: { token: string } }>('/hooks/unsubscribe/:token', async (req, reply) => {
      const found = who(req.params.token)
      reply.type('text/html; charset=utf-8')
      if (!found) return reply.code(404).send(page('This link is not valid', '<p>Use the link in the email you received.</p>'))
      return page('Stop promo emails?', `<p>${found.address.replace(/[&<>]/g, '')} will get no more marketing emails from this sender.</p><form method="post"><button style="font-size:16px;padding:10px 20px">Unsubscribe</button></form>`)
    })
    app.post<{ Params: { token: string } }>('/hooks/unsubscribe/:token', async (req, reply) => {
      const found = who(req.params.token)
      reply.type('text/html; charset=utf-8')
      if (!found) return reply.code(404).send(page('This link is not valid', ''))
      await optOut(found.appId, found.address, 'unsubscribe')
      return page('Unsubscribed', '<p>You won’t get any more promotional emails from us.</p>')
    })
  }

  return { routes, hooks, drain }
}
