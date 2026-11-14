import { schema, type Db } from '@bms/db'
import { cardDriver, payfastCardUpdateUrl, payfastConfirm, payfastForm, payfastNotification, payfastPage, type PayfastKeys } from '@bms/providers'
import { open, seal } from '@bms/shared'
import type { Billing, Cycle, Invoice, Paid } from '@bms/shared/account'
import { GRACE_DAYS, storageLimits } from '@bms/shared/limits'
import { number, rand } from '@bms/shared/numbers'
import { addMonths, channels, monthWindow, TOPUP_MONTHS, topUpPrice, validTopUp, WARN_PERCENT, windows, type Channel } from '@bms/shared/usage'
import { and, desc, eq, gt, gte, inArray, isNotNull, isNull, lt, lte, ne, or, sql } from 'drizzle-orm'
import type { FastifyBaseLogger } from 'fastify'
import type { BillingConfig } from '../../core/config'
import { refuse, type Member } from '../../core/http'
import type { Notifier } from '../../core/notify'
import type { AppService } from '../apps/service'
import { appUsage, buildBars, building, messages, onlineApps, planState, terms } from '../usage/service'

/**
 * What a workspace pays BMS: its plan, extra published apps, message top-ups and domains.
 *
 * A new workspace builds free for its trial. To carry on it pays for a month or a year, and
 * that day becomes its renewal day: the plan renews on it, and the month's building limit and
 * message allowances reset on it. Until it pays after the trial, building pauses and its Online
 * apps take a break; paying brings them back.
 *
 * Everything paid for starts as an invoice. A workspace with a saved card is charged at once,
 * through PayFast's token for that card; one without is sent to PayFast's own page, and that
 * first payment saves the card. An invoice is marked paid only when PayFast says the money
 * moved, and what was bought (the plan, messages, a domain) follows from that and nothing else.
 *
 * If a renewal fails, building carries on for a week while the owner is reminded, then pauses
 * until it is paid. published apps keep running.
 */

type InvoiceRow = typeof schema.invoices.$inferSelect
type Workspace = typeof schema.workspaces.$inferSelect
type Plan = typeof schema.plansCatalog.$inferSelect
const DAY = 24 * 60 * 60 * 1000
/** How long before a yearly plan renews its owners are reminded: twelve weeks, about 60 business days. */
const RENEWAL_NOTICE_DAYS = 84

/** A day as South Africa's calendar shows it, as YYYY-MM-DD. */
const dayOf = (at: Date) => new Date(at.getTime() + 2 * 60 * 60 * 1000).toISOString().slice(0, 10)
/** "14 December 2026". */
const longDay = (at: Date) => at.toLocaleDateString('en-ZA', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Johannesburg' })
const shortDay = (at: Date) => at.toLocaleDateString('en-ZA', { day: 'numeric', month: 'long', timeZone: 'Africa/Johannesburg' })
const count = (n: number, one: string, many = `${one}s`) => `${number(n)} ${n === 1 ? one : many}`

/** What a plan payment costs: a month with any extra published apps, or twelve months at the yearly price. */
export function planPrice(plan: Pick<Plan, 'priceCents' | 'yearlyPriceCents' | 'extraAppCents'>, cycle: Cycle, extras: number) {
  return cycle === 'yearly' ? plan.yearlyPriceCents * 12 : plan.priceCents + extras * plan.extraAppCents
}

/** What one more Online app costs for the rest of the current month: its monthly price for the days left. */
export function proratedExtra(extraAppCents: number, anchor: Date, now = new Date()) {
  const month = monthWindow(now, anchor)
  const daysLeft = Math.ceil((month.end.getTime() - now.getTime()) / DAY)
  const days = Math.round((month.end.getTime() - month.start.getTime()) / DAY)
  return { cents: Math.round((extraAppCents * daysLeft) / days), until: month.end }
}

/**
 * Whether building is paused for a workspace, and why: its trial ended unpaid, or a renewal
 * has been unpaid for longer than the grace period.
 */
export async function buildingPaused(db: Pick<Db, 'select'>, workspaceId: string, now = new Date()): Promise<'trial' | 'unpaid' | null> {
  const [row] = await db
    .select({ paidUntil: schema.workspaces.paidUntil, trialEndsAt: schema.workspaces.trialEndsAt, failedAt: schema.billing.failedAt })
    .from(schema.workspaces)
    .leftJoin(schema.billing, eq(schema.billing.workspaceId, schema.workspaces.id))
    .where(eq(schema.workspaces.id, workspaceId))
    .limit(1)
  if (!row) return null
  if (planState(row, null, now) === 'ended') return 'trial'
  return row.failedAt && now.getTime() > row.failedAt.getTime() + GRACE_DAYS * DAY ? 'unpaid' : null
}

/** Refuse to start building while the plan is unpaid. */
export async function requireBuilding(db: Pick<Db, 'select'>, workspaceId: string) {
  const paused = await buildingPaused(db, workspaceId)
  if (paused === 'trial') throw refuse(402, 'trial_over', 'Your free trial has ended. Choose monthly or yearly on the Billing page to keep building.')
  if (paused === 'unpaid') throw refuse(402, 'billing_paused', 'Building paused until your plan is paid. Pay it on the Billing page. Your published apps keep running.')
}

export function createBilling(deps: {
  db: Db
  config: BillingConfig & { STUDIO_URL: string; SECRETS_KEY: string }
  apps: Pick<AppService, 'setPaused' | 'measureStorage'>
  notify: Notifier
  log: FastifyBaseLogger
}) {
  const { db, config, notify, log } = deps
  const keys: PayfastKeys = { merchantId: config.PAYFAST_MERCHANT_ID, merchantKey: config.PAYFAST_MERCHANT_KEY, passphrase: config.PAYFAST_PASSPHRASE }
  const card = cardDriver(config.BILLING_DRIVER, { keys, sandbox: config.PAYFAST_SANDBOX })
  const whenPaid: Partial<Record<InvoiceRow['kind'], (invoice: InvoiceRow) => Promise<void>>> = {}

  const billingRow = async (workspaceId: string) => (await db.select().from(schema.billing).where(eq(schema.billing.workspaceId, workspaceId)).limit(1))[0] ?? null
  const setBilling = (workspaceId: string, set: Partial<typeof schema.billing.$inferInsert>) =>
    db
      .insert(schema.billing)
      .values({ workspaceId, ...set })
      .onConflictDoUpdate({ target: schema.billing.workspaceId, set: { ...set, updatedAt: new Date() } })

  /** published apps beyond what the plan includes. */
  const extrasOf = async (workspaceId: string, plan: Plan) => Math.max(0, (await onlineApps(db, workspaceId)) - plan.onlineApps)

  /** Give a workspace's published apps a break, or bring back the ones billing paused. */
  async function pauseOnline(workspaceId: string, paused: boolean) {
    const rows = await db
      .select({ id: schema.apps.id })
      .from(schema.apps)
      .innerJoin(schema.appEnvs, and(eq(schema.appEnvs.appId, schema.apps.id), eq(schema.appEnvs.env, 'live')))
      .where(
        and(
          eq(schema.apps.workspaceId, workspaceId),
          isNull(schema.apps.deletedAt),
          isNotNull(schema.appEnvs.version),
          // Only apps that are running are paused, and only billing's own pauses are lifted: one the owner paused stays so.
          paused ? isNull(schema.apps.pausedAt) : eq(schema.apps.pausedBy, 'billing'),
        ),
      )
    for (const { id } of rows) {
      await deps.apps.setPaused(id, paused)
      await db.update(schema.apps).set({ pausedBy: paused ? 'billing' : null }).where(eq(schema.apps.id, id))
    }
  }

  /** PayFast says an invoice was paid. Safe to hear twice: what was bought is handed over once. */
  async function settle(invoiceId: string, providerRef: string, token: string | null) {
    const [invoice] = await db
      .update(schema.invoices)
      .set({ status: 'paid', paidAt: new Date(), providerRef })
      .where(and(eq(schema.invoices.id, invoiceId), ne(schema.invoices.status, 'paid')))
      .returning()
    if (!invoice) return
    if (token) await setBilling(invoice.workspaceId, { cardToken: seal(token, config.SECRETS_KEY) })

    if (invoice.kind === 'topup') {
      const expiresAt = addMonths(invoice.paidAt ?? new Date(), TOPUP_MONTHS)
      const bought = [
        { channel: 'sms' as const, amount: invoice.sms ?? 0 },
        { channel: 'email' as const, amount: invoice.emails ?? 0 },
      ].filter((b) => b.amount > 0)
      for (const b of bought) await db.insert(schema.messageTopUps).values({ workspaceId: invoice.workspaceId, invoiceId: invoice.id, expiresAt, ...b }).onConflictDoNothing()
    }

    if (invoice.kind === 'plan' && invoice.until && invoice.cycle) {
      const [workspace] = await db.select().from(schema.workspaces).where(eq(schema.workspaces.id, invoice.workspaceId)).limit(1)
      if (workspace) {
        const first = !workspace.paidUntil
        await db
          .update(schema.workspaces)
          .set({
            paidUntil: invoice.until,
            cycle: invoice.cycle,
            nextCycle: null,
            // The first payment sets the renewal day; on a monthly plan extra apps ride on the plan's own invoice.
            ...(first && { anchorAt: invoice.createdAt }),
            ...(invoice.cycle === 'monthly' && { appsPaidUntil: null }),
          })
          .where(eq(schema.workspaces.id, workspace.id))
        if (first) {
          // The month starts again on the payment day. Building the BMS team gave during the trial moves with it.
          await db
            .update(schema.buildingGrants)
            .set({ monthStart: monthWindow(invoice.createdAt, invoice.createdAt).start })
            .where(and(eq(schema.buildingGrants.workspaceId, workspace.id), eq(schema.buildingGrants.monthStart, monthWindow(invoice.createdAt, workspace.anchorAt).start)))
          await pauseOnline(workspace.id, false)
        }
      }
    }

    if (invoice.kind === 'apps' && invoice.until) {
      // Only ever moved forward: a prorated charge for one more app never shortens what is paid.
      await db
        .update(schema.workspaces)
        .set({ appsPaidUntil: invoice.until })
        .where(and(eq(schema.workspaces.id, invoice.workspaceId), or(isNull(schema.workspaces.appsPaidUntil), lt(schema.workspaces.appsPaidUntil, invoice.until))))
    }

    if (invoice.kind === 'plan' || invoice.kind === 'apps') {
      const owed = await db
        .select({ id: schema.invoices.id })
        .from(schema.invoices)
        .where(and(eq(schema.invoices.workspaceId, invoice.workspaceId), inArray(schema.invoices.kind, ['plan', 'apps']), ne(schema.invoices.status, 'paid'), ne(schema.invoices.status, 'pending')))
      if (!owed.length) await setBilling(invoice.workspaceId, { failedAt: null, remindedAt: null })
    }
    await whenPaid[invoice.kind]?.(invoice)
  }

  /** Charge the saved card for an invoice. False when there is no card or the charge did not go through. */
  async function chargeCard(invoice: InvoiceRow): Promise<{ ok: true } | { ok: false; reason: string | null }> {
    const row = await billingRow(invoice.workspaceId)
    if (!row?.cardToken) return { ok: false, reason: null }
    const result = await card
      .charge(open(row.cardToken, config.SECRETS_KEY), { amountCents: invoice.amountCents, itemName: invoice.description, reference: invoice.id })
      .catch((err: Error) => ({ ok: false as const, reason: err.message }))
    if (!result.ok) {
      log.warn(`invoice ${invoice.number}: the card was not charged: ${result.reason}`)
      await db.update(schema.invoices).set({ status: 'failed' }).where(and(eq(schema.invoices.id, invoice.id), ne(schema.invoices.status, 'paid')))
      return { ok: false, reason: result.reason }
    }
    await settle(invoice.id, result.paymentId, null)
    return { ok: true }
  }

  /** Pay an invoice now: with the saved card, or by sending the owner to PayFast's page. */
  async function pay(invoice: InvoiceRow): Promise<Paid> {
    const charged = await chargeCard(invoice)
    if (charged.ok) return { paid: true }
    if (charged.reason !== null) throw refuse(402, 'card_declined', 'Card declined. Check with your bank or try another card.')
    return { paid: false, redirect: `${config.STUDIO_URL}/api/billing/pay/${invoice.id}` }
  }

  const invoiceView = (row: InvoiceRow): Invoice => ({ id: row.id, number: row.number, at: (row.paidAt ?? row.createdAt).toISOString(), description: row.description, amountCents: row.amountCents, status: row.status })

  const planLine = (plan: Plan, cycle: Cycle, from: Date) => `${plan.name} plan · ${cycle === 'yearly' ? 'year' : 'month'} from ${longDay(from)}`

  /** Tell the owners once a month about each usage notice. */
  async function noticeOnce(workspaceId: string, month: Date, key: string, notice: Parameters<Notifier['tell']>[2]) {
    const row = await billingRow(workspaceId)
    const current = row?.notices?.month === month.toISOString() ? row.notices.sent : []
    if (current.includes(key)) return
    await setBilling(workspaceId, { notices: { month: month.toISOString(), sent: [...current, key] } })
    await notify.tell(workspaceId, 'usage', notice)
  }

  /** Renew one workspace's plan, and on a yearly plan its extra published apps, when they are due. */
  async function renew(workspace: Workspace, plan: Plan, now: Date) {
    const due: InvoiceRow[] = []
    if (workspace.paidUntil && workspace.paidUntil <= now) {
      const cycle = workspace.nextCycle ?? workspace.cycle
      const extras = await extrasOf(workspace.id, plan)
      const [invoice] = await db
        .insert(schema.invoices)
        .values({
          workspaceId: workspace.id,
          kind: 'plan',
          period: dayOf(workspace.paidUntil),
          cycle,
          until: addMonths(workspace.paidUntil, cycle === 'yearly' ? 12 : 1, workspace.anchorAt),
          description: `${planLine(plan, cycle, workspace.paidUntil)}${cycle === 'monthly' && extras ? ` · with ${count(extras, 'extra published app')}` : ''}`,
          amountCents: planPrice(plan, cycle, extras),
        })
        .onConflictDoNothing()
        .returning()
      if (invoice) due.push(invoice)
    }
    // On a yearly plan, extra published apps are charged a month at a time on the renewal day.
    if (workspace.paidUntil && workspace.paidUntil > now && workspace.cycle === 'yearly' && (!workspace.appsPaidUntil || workspace.appsPaidUntil <= now)) {
      const extras = await extrasOf(workspace.id, plan)
      const from = workspace.appsPaidUntil ?? now
      const period = dayOf(from)
      const [known] = await db
        .select({ id: schema.invoices.id })
        .from(schema.invoices)
        .where(and(eq(schema.invoices.workspaceId, workspace.id), eq(schema.invoices.kind, 'apps'), eq(schema.invoices.period, period)))
        .limit(1)
      if (extras && !known) {
        const until = workspace.appsPaidUntil ? addMonths(from, 1, workspace.anchorAt) : monthWindow(now, workspace.anchorAt).end
        const [invoice] = await db
          .insert(schema.invoices)
          .values({ workspaceId: workspace.id, kind: 'apps', period, until, description: `${count(extras, 'extra published app')} · month from ${longDay(from)}`, amountCents: extras * plan.extraAppCents })
          .returning()
        due.push(invoice!)
      }
    }
    for (const invoice of due) {
      if ((await chargeCard(invoice)).ok) continue
      await setBilling(workspace.id, { failedAt: now, remindedAt: now })
      await notify.tell(workspace.id, 'attention', {
        subject: 'Payment failed',
        text: `We could not charge your card for ${invoice.description}. Pay it on the Billing page within ${GRACE_DAYS} days to keep building. Your published apps keep running either way.`,
        path: '/billing',
      })
    }
  }

  return {
    /** Give a workspace's published apps a break, or bring back the ones billing paused: for an operator who extends a trial. */
    setOnlinePaused: pauseOnline,

    /** Run this when an invoice of a kind is paid, to hand over what was bought. */
    onPaid(kind: InvoiceRow['kind'], handler: (invoice: InvoiceRow) => Promise<void>) {
      whenPaid[kind] = handler
    },

    /** Make an invoice and pay it. Used for anything bought on the spot, such as a domain. */
    async charge(viewer: Member, item: { kind: 'domain'; description: string; amountCents: number; domain?: string; appId?: string }): Promise<Paid> {
      const [invoice] = await db.insert(schema.invoices).values({ workspaceId: viewer.workspace.id, createdBy: viewer.user.id, ...item }).returning()
      return pay(invoice!)
    },

    /** Charge the saved card for something the platform itself bills, such as a renewal. True when it was paid. */
    async chargeSaved(workspaceId: string, item: { kind: 'domain'; description: string; amountCents: number; domain?: string; appId?: string }): Promise<boolean> {
      const [invoice] = await db.insert(schema.invoices).values({ workspaceId, ...item }).returning()
      const charged = await chargeCard(invoice!)
      // With no card on file the invoice still stands, for the owner to pay on the Billing page.
      if (!charged.ok && charged.reason === null) await db.update(schema.invoices).set({ status: 'failed' }).where(eq(schema.invoices.id, invoice!.id))
      return charged.ok
    },

    async view(viewer: Member, now = new Date()): Promise<Billing> {
      const workspaceId = viewer.workspace.id
      const { workspace, plan } = await terms(db, workspaceId)
      const row = await billingRow(workspaceId)
      const invoices = await db.select().from(schema.invoices).where(eq(schema.invoices.workspaceId, workspaceId)).orderBy(desc(schema.invoices.createdAt)).limit(36)
      const owed = invoices.find((i) => (i.kind === 'plan' || i.kind === 'apps') && i.status === 'failed')
      const pausesAt = row?.failedAt ? new Date(row.failedAt.getTime() + GRACE_DAYS * DAY) : null
      const [testApps] = await db
        .select({ n: sql<number>`count(*)::int` })
        .from(schema.apps)
        .leftJoin(schema.appEnvs, and(eq(schema.appEnvs.appId, schema.apps.id), eq(schema.appEnvs.env, 'live')))
        .where(and(eq(schema.apps.workspaceId, workspaceId), isNull(schema.apps.deletedAt), sql`${schema.appEnvs.version} is null`))
      return {
        workspace: workspace.name,
        plan: {
          name: plan.name,
          monthlyCents: plan.priceCents,
          yearlyCents: plan.yearlyPriceCents,
          cycle: workspace.cycle,
          nextCycle: workspace.nextCycle,
          trialEndsAt: workspace.paidUntil ? null : (workspace.trialEndsAt?.toISOString() ?? null),
          renewsAt: workspace.paidUntil?.toISOString() ?? null,
          state: planState(workspace, row?.failedAt ?? null, now),
        },
        building: buildBars(await building(db, workspaceId, now)),
        messages: await messages(db, workspaceId, now),
        apps: { online: await onlineApps(db, workspaceId), included: plan.onlineApps, extraCents: plan.extraAppCents, test: testApps?.n ?? 0, testLimit: plan.testApps },
        usage: await appUsage(db, workspaceId, now),
        card: {
          saved: Boolean(row?.cardToken),
          // PayFast has no card-change page in its sandbox.
          changeUrl: row?.cardToken && !config.PAYFAST_SANDBOX ? payfastCardUpdateUrl(open(row.cardToken, config.SECRETS_KEY), `${config.STUDIO_URL}/billing`) : null,
        },
        due: owed && pausesAt ? { invoiceId: owed.id, amountCents: owed.amountCents, pausesOn: pausesAt.toISOString(), paused: now > pausesAt } : null,
        // An invoice the owner walked away from on PayFast's page is not worth showing.
        invoices: invoices.filter((i) => i.status !== 'pending').map(invoiceView),
        canManage: viewer.role === 'owner',
      }
    },

    /**
     * Pay for the plan for the first time, monthly or yearly: from the trial, or after it ended.
     * The day it is paid becomes the renewal day.
     */
    async startPlan(viewer: Member, cycle: Cycle, now = new Date()): Promise<Paid> {
      const { workspace, plan } = await terms(db, viewer.workspace.id)
      if (workspace.paidUntil) throw refuse(409, 'already_paid', 'Your plan is already paid. To switch between monthly and yearly, choose it for your next renewal.')
      const extras = await extrasOf(workspace.id, plan)
      const values = {
        cycle,
        until: addMonths(now, cycle === 'yearly' ? 12 : 1),
        description: `${planLine(plan, cycle, now)}${cycle === 'monthly' && extras ? ` · with ${count(extras, 'extra published app')}` : ''}`,
        amountCents: planPrice(plan, cycle, extras),
        createdAt: now,
      }
      // Paying twice on one day, say after leaving PayFast's page, reuses that day's invoice.
      const [open_] = await db
        .select()
        .from(schema.invoices)
        .where(and(eq(schema.invoices.workspaceId, workspace.id), eq(schema.invoices.kind, 'plan'), eq(schema.invoices.period, dayOf(now)), ne(schema.invoices.status, 'paid')))
        .limit(1)
      const [invoice] = open_
        ? await db.update(schema.invoices).set(values).where(eq(schema.invoices.id, open_.id)).returning()
        : await db.insert(schema.invoices).values({ workspaceId: workspace.id, createdBy: viewer.user.id, kind: 'plan', period: dayOf(now), ...values }).returning()
      return pay(invoice!)
    },

    /** Choose monthly or yearly for the next renewal. */
    async setCycle(viewer: Member, cycle: Cycle) {
      const { workspace } = await terms(db, viewer.workspace.id)
      if (!workspace.paidUntil) throw refuse(409, 'not_paid', 'Choose monthly or yearly when you pay for your plan.')
      await db
        .update(schema.workspaces)
        .set({ nextCycle: cycle === workspace.cycle ? null : cycle })
        .where(eq(schema.workspaces.id, workspace.id))
    },

    /** Buy messages: an amount the slider allows. */
    async topUp(viewer: Member, channel: Channel, amount: number): Promise<Paid> {
      if (!channels.includes(channel) || !validTopUp(channel, amount)) throw refuse(400, 'invalid', 'Pick an amount on the slider.')
      const [invoice] = await db
        .insert(schema.invoices)
        .values({
          workspaceId: viewer.workspace.id,
          createdBy: viewer.user.id,
          kind: 'topup',
          description: `${count(amount, channel === 'sms' ? 'SMS' : 'email', channel === 'sms' ? 'SMS' : 'emails')} top-up`,
          amountCents: topUpPrice(channel, amount),
          ...(channel === 'sms' ? { sms: amount } : { emails: amount }),
        })
        .returning()
      return pay(invoice!)
    },

    /**
     * What putting one more app online costs: nothing while the plan's included apps are not
     * all used, or one more app's monthly price, and today's share of it for the days left.
     */
    async extraApp(workspaceId: string, now = new Date()) {
      const { workspace, plan } = await terms(db, workspaceId)
      if ((await onlineApps(db, workspaceId)) < plan.onlineApps) return null
      const { cents } = proratedExtra(plan.extraAppCents, workspace.anchorAt, now)
      const row = await billingRow(workspaceId)
      // It is charged to the saved card when it goes online, so the plan must be paid and a card saved.
      const problem =
        planState(workspace, row?.failedAt ?? null, now) !== 'paid'
          ? `Your plan includes ${plan.onlineApps} published apps. Pay for your plan on the Billing page to put another one online.`
          : !row?.cardToken
            ? 'Save a card on the Billing page to put another app online.'
            : null
      return { monthlyCents: plan.extraAppCents, todayCents: cents, included: plan.onlineApps, problem }
    },

    /**
     * Charge for one more Online app, as it goes online. Needs the plan paid and a card saved:
     * there is no PayFast page in the middle of a publish, and a review may end long after it.
     */
    async chargeExtraApp(workspaceId: string, app: { name: string }, userId: string | null, now = new Date()) {
      const { workspace, plan } = await terms(db, workspaceId)
      if (planState(workspace, (await billingRow(workspace.id))?.failedAt ?? null, now) !== 'paid') {
        throw refuse(402, 'pay_first', `Your plan includes ${plan.onlineApps} published apps. Pay for your plan on the Billing page to put another one online.`)
      }
      if (!(await billingRow(workspace.id))?.cardToken) throw refuse(402, 'no_card', 'Save a card on the Billing page to put another app online.')
      const { cents, until } = proratedExtra(plan.extraAppCents, workspace.anchorAt, now)
      const [invoice] = await db
        .insert(schema.invoices)
        .values({
          workspaceId: workspace.id,
          createdBy: userId,
          kind: 'apps',
          until: workspace.cycle === 'yearly' ? until : null,
          description: `${app.name} · extra published app to ${shortDay(until)}`,
          amountCents: cents,
        })
        .returning()
      const charged = await chargeCard(invoice!)
      if (!charged.ok) throw refuse(402, 'card_declined', 'Card declined. Check with your bank, or change your card on the Billing page.')
    },

    /** Pay an invoice that is still owed: a renewal after a failed charge. */
    async payInvoice(viewer: Member, invoiceId: string): Promise<Paid> {
      const [invoice] = await db.select().from(schema.invoices).where(and(eq(schema.invoices.id, invoiceId), eq(schema.invoices.workspaceId, viewer.workspace.id))).limit(1)
      if (!invoice || invoice.status === 'paid') throw refuse(404, 'not_found', 'That invoice is not waiting to be paid.')
      return pay(invoice)
    },

    /** The page that sends the owner on to PayFast to pay an invoice, saving the card for next time. */
    async payPage(viewer: Member, invoiceId: string): Promise<string> {
      const [invoice] = await db.select().from(schema.invoices).where(and(eq(schema.invoices.id, invoiceId), eq(schema.invoices.workspaceId, viewer.workspace.id))).limit(1)
      if (!invoice || invoice.status === 'paid') throw refuse(404, 'not_found', 'That invoice is not waiting to be paid.')
      return payfastPage(
        payfastForm(
          keys,
          {
            returnUrl: `${config.STUDIO_URL}/billing?paid=${invoice.number}`,
            cancelUrl: `${config.STUDIO_URL}/billing`,
            notifyUrl: `${config.STUDIO_URL}/api/hooks/payfast`,
            reference: invoice.id,
            amountCents: invoice.amountCents,
            itemName: `BMS: ${invoice.description}`,
            tokenize: true,
          },
          config.PAYFAST_SANDBOX,
        ),
      )
    },

    /** PayFast's notification about one of BMS's own invoices. Gives why it was refused, or null. */
    async notification(rawBody: string, ip: string): Promise<string | null> {
      const told = payfastNotification(rawBody, keys)
      if (!told) return 'its signature is not PayFast’s'
      const [invoice] = /^[0-9a-f-]{36}$/.test(told.reference) ? await db.select().from(schema.invoices).where(eq(schema.invoices.id, told.reference)).limit(1) : []
      if (!invoice) return `there is no invoice ${told.reference}`
      if (!told.complete) return null
      if (Math.abs(told.amountCents - invoice.amountCents) > 1) return `PayFast reported ${told.amountCents} cents, the invoice is for ${invoice.amountCents}`
      if (config.PAYFAST_ONLINE) {
        const problem = await payfastConfirm(rawBody, ip, config.PAYFAST_SANDBOX)
        if (problem) return problem
      }
      await settle(invoice.id, told.paymentId, told.token)
      return null
    },

    /** After a build step finished: tell the owners once a month when most of the month's building is used. */
    async buildingUsed(workspaceId: string, now = new Date()) {
      const used = await building(db, workspaceId, now)
      const month = used.windows.month
      if (used.used.month >= used.limits.month) {
        await noticeOnce(workspaceId, month.start, 'building-100', {
          subject: 'This month’s build usage is used up',
          text: `Your workspace has used this month’s build usage. It’s back on ${shortDay(month.end)}. Your apps keep running.`,
          path: '/billing',
        })
      } else if (used.used.month >= (used.limits.month * WARN_PERCENT) / 100) {
        await noticeOnce(workspaceId, month.start, 'building-80', {
          subject: `${WARN_PERCENT}% of this month’s build usage used`,
          text: `Your workspace has used ${WARN_PERCENT}% of this month’s build usage. It resets on ${shortDay(month.end)}.`,
          path: '/billing',
        })
      }
    },

    /**
     * Tell owners when their apps have used most of a month's texts or emails, and again when
     * they are all gone. Only workspaces whose apps sent something in the last few minutes are looked at.
     */
    async messagesUsed(now = new Date()) {
      const busy = await db
        .selectDistinct({ workspaceId: schema.apps.workspaceId })
        .from(schema.messageLog)
        .innerJoin(schema.apps, eq(schema.apps.id, schema.messageLog.appId))
        .where(and(gte(schema.messageLog.createdAt, new Date(now.getTime() - 5 * 60_000)), isNotNull(schema.apps.workspaceId)))
      for (const { workspaceId } of busy) {
        if (!workspaceId) continue
        const { workspace } = await terms(db, workspaceId)
        const month = windows(now, workspace.anchorAt).month
        const usage = await messages(db, workspaceId, now)
        for (const channel of channels) {
          const u = usage[channel]
          const name = channel === 'sms' ? 'SMS' : 'emails'
          if (u.topUps > 0) continue
          if (u.used >= u.allowance) {
            await noticeOnce(workspaceId, month.start, `${channel}-100`, {
              subject: `Your apps have used all ${number(u.allowance)} ${name} this month`,
              text:
                channel === 'sms'
                  ? `SMS are paused until ${shortDay(month.end)}, or until you top up on the Billing page. Login codes go by email to people who have one.`
                  : `Emails are paused until ${shortDay(month.end)}, or until you top up on the Billing page.`,
              path: '/billing',
            })
          } else if (u.used >= (u.allowance * WARN_PERCENT) / 100) {
            await noticeOnce(workspaceId, month.start, `${channel}-80`, {
              subject: `${WARN_PERCENT}% of this month’s ${name} used`,
              text: `Your apps have sent ${number(u.used)} of ${number(u.allowance)} ${name} this month. Top up on the Billing page so nothing stops before ${shortDay(month.end)}.`,
              path: '/billing',
            })
          }
        }
      }
    },

    /**
     * Measure every app's files and database, and tell the owner when one comes near its limit
     * and again when it reaches it. A full bucket refuses new files; a full database stops the
     * app being published until it is smaller.
     */
    async storageChecked() {
      await deps.apps.measureStorage()
      const rows = await db
        .select({ env: schema.appEnvs, app: { id: schema.apps.id, name: schema.apps.name, workspaceId: schema.apps.workspaceId } })
        .from(schema.appEnvs)
        .innerJoin(schema.apps, eq(schema.apps.id, schema.appEnvs.appId))
        .where(and(isNull(schema.apps.deletedAt), isNotNull(schema.appEnvs.measuredAt)))
      for (const { env, app } of rows) {
        const limit = storageLimits[env.env]
        const share = Math.max((env.filesBytes ?? 0) / limit.files, (env.databaseBytes ?? 0) / limit.database)
        const state = share >= 1 ? 'full' : share >= WARN_PERCENT / 100 ? 'warn' : null
        if (state === env.storageTold) continue
        await db.update(schema.appEnvs).set({ storageTold: state }).where(and(eq(schema.appEnvs.appId, env.appId), eq(schema.appEnvs.env, env.env)))
        // Only getting fuller is news: shrinking back under a line is not told.
        if (!state || (state === 'warn' && env.storageTold === 'full')) continue
        const where = env.env === 'live' ? 'Online' : 'Test'
        const mb = (bytes: number) => `${Math.round(bytes / 1_000_000)} MB`
        await notify.tell(app.workspaceId, 'usage', {
          subject: state === 'full' ? `${app.name} is out of storage in ${where}` : `${app.name} is nearly out of storage in ${where}`,
          text: `${app.name} in ${where} may keep ${mb(limit.files)} of files and a ${mb(limit.database)} database. ${
            state === 'full' ? 'It has reached that, so new files are refused and it can’t be published until it is smaller.' : `It has used ${WARN_PERCENT}% of it.`
          } Delete what it no longer needs from its Data and Files pages.`,
          path: `/apps/${app.id}?view=dashboard&section=files`,
        })
      }
    },

    /**
     * Trials, renewals and reminders. Safe to run as often as wanted: each renewal is invoiced
     * once. An operator can run it for one workspace alone.
     */
    async tick(now = new Date(), onlyWorkspaceId?: string) {
      const only = onlyWorkspaceId ? eq(schema.workspaces.id, onlyWorkspaceId) : undefined
      const day = (at: Date) => shortDay(at)

      // Three days before a trial ends, and when it has.
      const ending = await db
        .select()
        .from(schema.workspaces)
        .where(and(only, isNull(schema.workspaces.paidUntil), isNotNull(schema.workspaces.trialEndsAt), lte(schema.workspaces.trialEndsAt, new Date(now.getTime() + 3 * DAY)), or(isNull(schema.workspaces.trialTold), ne(schema.workspaces.trialTold, 'ended'))))
      for (const workspace of ending) {
        const ended = workspace.trialEndsAt! <= now
        if (!ended && workspace.trialTold === 'soon') continue
        await db.update(schema.workspaces).set({ trialTold: ended ? 'ended' : 'soon' }).where(eq(schema.workspaces.id, workspace.id))
        if (ended) await pauseOnline(workspace.id, true)
        await notify.tell(workspace.id, 'attention', {
          subject: ended ? 'Your free trial has ended' : 'Your free trial ends soon',
          text: ended
            ? 'Your free trial is over, so building is paused and your published apps are taking a break. Choose monthly or yearly on the Billing page and everything carries on where it stopped.'
            : `Your free trial ends on ${day(workspace.trialEndsAt!)}. Choose monthly or yearly on the Billing page to keep building and keep your apps online.`,
          path: '/billing',
        })
      }

      // About twelve weeks before a yearly plan renews, within the 40 to 80 business days the
      // Consumer Protection Act asks for, so the owner can switch to monthly or cancel in time.
      const yearEnding = await db
        .select({ workspace: schema.workspaces, plan: schema.plansCatalog })
        .from(schema.workspaces)
        .innerJoin(schema.plansCatalog, eq(schema.plansCatalog.key, schema.workspaces.plan))
        .where(
          and(
            only,
            eq(schema.workspaces.cycle, 'yearly'),
            or(isNull(schema.workspaces.nextCycle), eq(schema.workspaces.nextCycle, 'yearly')),
            gt(schema.workspaces.paidUntil, now),
            lte(schema.workspaces.paidUntil, new Date(now.getTime() + RENEWAL_NOTICE_DAYS * DAY)),
            or(isNull(schema.workspaces.renewalTold), ne(schema.workspaces.renewalTold, schema.workspaces.paidUntil)),
          ),
        )
      for (const { workspace, plan } of yearEnding) {
        await db.update(schema.workspaces).set({ renewalTold: workspace.paidUntil }).where(eq(schema.workspaces.id, workspace.id))
        await notify.tell(workspace.id, 'attention', {
          subject: `Your yearly plan renews on ${day(workspace.paidUntil!)}`,
          text: `Your yearly BMS plan renews on ${day(workspace.paidUntil!)} for ${rand(planPrice(plan, 'yearly', 0))}, charged to your saved card. To switch to monthly, choose it on the Billing page before then. To cancel, tell us from the Help page.`,
          path: '/billing',
          required: true,
        })
      }

      // Renewals: the plan when it is due, and a yearly plan's extra apps each month.
      const renewing = await db
        .select({ workspace: schema.workspaces, plan: schema.plansCatalog })
        .from(schema.workspaces)
        .innerJoin(schema.plansCatalog, eq(schema.plansCatalog.key, schema.workspaces.plan))
        .where(and(only, isNotNull(schema.workspaces.paidUntil), or(lte(schema.workspaces.paidUntil, now), and(eq(schema.workspaces.cycle, 'yearly'), or(isNull(schema.workspaces.appsPaidUntil), lte(schema.workspaces.appsPaidUntil, now))))))
      for (const { workspace, plan } of renewing) await renew(workspace, plan, now)

      // Every second day of the grace period, and once when building pauses.
      const unpaid = await db
        .select()
        .from(schema.billing)
        .where(and(onlyWorkspaceId ? eq(schema.billing.workspaceId, onlyWorkspaceId) : undefined, isNotNull(schema.billing.failedAt), lt(schema.billing.remindedAt, new Date(now.getTime() - 2 * DAY))))
      for (const row of unpaid) {
        const pausesAt = row.failedAt!.getTime() + GRACE_DAYS * DAY
        // After the pause, one last notice and then no more.
        if (row.remindedAt!.getTime() > pausesAt) continue
        await setBilling(row.workspaceId, { remindedAt: now })
        const paused = now.getTime() > pausesAt
        await notify.tell(row.workspaceId, 'attention', {
          subject: paused ? 'Building paused until your plan is paid' : 'Your plan is still unpaid',
          text: paused
            ? 'Your plan’s renewal has not been paid, so building is paused. Pay it on the Billing page. Your published apps keep running.'
            : `Your plan’s renewal has not been paid. Building pauses on ${day(new Date(pausesAt))} unless it is paid before then.`,
          path: '/billing',
        })
      }
    },

    /** Renewals that are owed, for whoever needs to see them. */
    owed: (workspaceId: string) =>
      db
        .select()
        .from(schema.invoices)
        .where(and(eq(schema.invoices.workspaceId, workspaceId), inArray(schema.invoices.status, ['pending', 'failed']), inArray(schema.invoices.kind, ['plan', 'apps']), gt(schema.invoices.amountCents, 0))),
  }
}

export type BillingService = ReturnType<typeof createBilling>
